import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  LineChart,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { apiFetch, readApiError } from '../utils/apiClient';
import { MAX_PDF_FILE_BYTES } from '../utils/imageCompress';
import type {
  CorporateAlertCategory,
  CorporateAlertItem,
  CorporateAlertPrefsRecord,
  CorporateAlertsFeedResponse,
  SavedCorporateAlertRecord,
  SearchResultItem,
  WhatsAppConfigStatusResponse,
  WhatsAppDispatchResult,
} from '../types/market';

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

interface CorporateAlertsViewProps {
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  isGuestMode: boolean;
  prefs: CorporateAlertPrefsRecord | CorporateAlertPrefsDraft;
  savedAlerts: SavedCorporateAlertRecord[];
  onSavePrefs: (next: CorporateAlertPrefsDraft) => Promise<void>;
  onSaveAlert: (
    alert: CorporateAlertItem,
    whatsappMeta?: {
      status: 'NONE' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
      messageId?: string;
    }
  ) => Promise<void>;
  onDeleteSavedAlert: (alertId: string) => Promise<void>;
  onOpenChart: (symbol: string) => void;
}

type AlertsFilterTab = 'ALL' | 'EARNINGS' | 'ACTIONS' | 'SAVED';

const CATEGORY_META: Record<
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

function formatCroreValue(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 1 })} Cr`;
}

function formatSignedDelta(val: number | null | undefined): string {
  if (typeof val !== 'number' || !Number.isFinite(val)) return '';
  return `${val >= 0 ? '+' : ''}${val.toFixed(1)}% YoY`;
}

function formatRelativeDate(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return 'Recent';
  const diffMs = Date.now() - dt.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins >= 0 && mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs >= 0 && hrs < 24) return `${hrs}h ago`;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function buildKeyMetricSummary(alert: CorporateAlertItem): string {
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

export function CorporateAlertsView({
  portfolioSymbols,
  watchlistSymbols,
  isGuestMode,
  prefs,
  savedAlerts,
  onSavePrefs,
  onSaveAlert,
  onDeleteSavedAlert,
  onOpenChart,
}: CorporateAlertsViewProps) {
  const { isBeginner } = useExperienceMode();

  // Feed state
  const [feed, setFeed] = useState<CorporateAlertsFeedResponse | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [uploadedAlerts, setUploadedAlerts] = useState<CorporateAlertItem[]>([]);

  // Progressive disclosure panels (all collapsed by default — clean essentials first)
  const [showWhatsappPanel, setShowWhatsappPanel] = useState(false);
  const [showPdfPanel, setShowPdfPanel] = useState(false);
  const [showTrackedPanel, setShowTrackedPanel] = useState(false);

  // Filters
  const [activeTab, setActiveTab] = useState<AlertsFilterTab>('ALL');
  const [scopeFilter, setScopeFilter] = useState<'TRACKED' | 'ALL_MARKET'>('TRACKED');
  const [searchQuery, setSearchQuery] = useState('');

  // WhatsApp Cloud API status & local preference draft
  const [waStatus, setWaStatus] = useState<WhatsAppConfigStatusResponse | null>(null);
  const [waStatusLoading, setWaStatusLoading] = useState(false);
  const [phoneDraft, setPhoneDraft] = useState(prefs.whatsappPhone || '');
  const [deliveryModeDraft, setDeliveryModeDraft] = useState<'text' | 'template'>(
    prefs.whatsappDeliveryMode || 'text'
  );
  const [templateNameDraft, setTemplateNameDraft] = useState(
    prefs.whatsappTemplateName || 'hello_world'
  );
  const [autoDispatchDraft, setAutoDispatchDraft] = useState(Boolean(prefs.autoDispatchWhatsApp));
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Per-alert actions & feedback
  const [summarizingId, setSummarizingId] = useState<string | null>(null);
  const [sendingAlertId, setSendingAlertId] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<{
    tone: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [previewDispatch, setPreviewDispatch] = useState<{
    title: string;
    result: WhatsAppDispatchResult;
  } | null>(null);
  const [copiedPreview, setCopiedPreview] = useState(false);

  // Custom ticker search inside Tracked Stocks drawer
  const [tickerQuery, setTickerQuery] = useState('');
  const [tickerResults, setTickerResults] = useState<SearchResultItem[]>([]);
  const [tickerSearching, setTickerSearching] = useState(false);

  // Filing PDF uploader state
  const [pdfHintSymbol, setPdfHintSymbol] = useState('');
  const [pdfUploading, setPdfUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync draft form when persisted prefs load/change
  useEffect(() => {
    setPhoneDraft(prefs.whatsappPhone || '');
    setDeliveryModeDraft(prefs.whatsappDeliveryMode || 'text');
    setTemplateNameDraft(prefs.whatsappTemplateName || 'hello_world');
    setAutoDispatchDraft(Boolean(prefs.autoDispatchWhatsApp));
  }, [
    prefs.whatsappPhone,
    prefs.whatsappDeliveryMode,
    prefs.whatsappTemplateName,
    prefs.autoDispatchWhatsApp,
  ]);

  const effectivePortfolioSymbols = useMemo(
    () => (prefs.autoSyncPortfolio ? portfolioSymbols : []),
    [prefs.autoSyncPortfolio, portfolioSymbols]
  );
  const effectiveWatchlistSymbols = useMemo(
    () => (prefs.autoSyncWatchlist ? watchlistSymbols : []),
    [prefs.autoSyncWatchlist, watchlistSymbols]
  );

  const trackedKey = useMemo(
    () =>
      [
        ...effectivePortfolioSymbols,
        ...effectiveWatchlistSymbols,
        ...(prefs.customSymbols || []),
        '|M|',
        ...(prefs.mutedSymbols || []),
        '|C|',
        ...(prefs.enabledCategories || []),
      ]
        .sort()
        .join(','),
    [
      effectivePortfolioSymbols,
      effectiveWatchlistSymbols,
      prefs.customSymbols,
      prefs.mutedSymbols,
      prefs.enabledCategories,
    ]
  );

  const totalTrackedCount = useMemo(() => {
    const muted = new Set((prefs.mutedSymbols || []).map((s) => s.toUpperCase()));
    const combined = new Set(
      [...effectivePortfolioSymbols, ...effectiveWatchlistSymbols, ...(prefs.customSymbols || [])]
        .map((s) => s.toUpperCase())
        .filter((s) => s && !muted.has(s))
    );
    return combined.size;
  }, [effectivePortfolioSymbols, effectiveWatchlistSymbols, prefs.customSymbols, prefs.mutedSymbols]);

  const fetchWhatsAppStatus = useCallback(async () => {
    setWaStatusLoading(true);
    try {
      const res = await fetch('/api/alerts/whatsapp/status');
      if (res.ok) {
        const data = (await res.json()) as WhatsAppConfigStatusResponse;
        setWaStatus(data);
      }
    } catch {
      // ignore non-fatal
    } finally {
      setWaStatusLoading(false);
    }
  }, []);

  const fetchFeed = useCallback(
    async (forceRefresh = false) => {
      setFeedLoading(true);
      setFeedError(null);
      try {
        const res = await fetch('/api/alerts/feed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            portfolioSymbols: effectivePortfolioSymbols,
            watchlistSymbols: effectiveWatchlistSymbols,
            customSymbols: prefs.customSymbols || [],
            mutedSymbols: prefs.mutedSymbols || [],
            categories: prefs.enabledCategories || DEFAULT_CORPORATE_ALERT_PREFS.enabledCategories,
            forceRefresh,
          }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || 'Unable to load live exchange filings.');
        }
        const data = (await res.json()) as CorporateAlertsFeedResponse;
        setFeed(data);
        // Default to All Market automatically when user has no tracked stocks yet
        if (data.trackedSymbols.length === 0) {
          setScopeFilter('ALL_MARKET');
        }
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : 'Failed to fetch corporate alerts.');
      } finally {
        setFeedLoading(false);
      }
    },
    [
      effectivePortfolioSymbols,
      effectiveWatchlistSymbols,
      prefs.customSymbols,
      prefs.mutedSymbols,
      prefs.enabledCategories,
    ]
  );

  useEffect(() => {
    void fetchFeed(false);
  }, [trackedKey, fetchFeed]);

  useEffect(() => {
    void fetchWhatsAppStatus();
  }, [fetchWhatsAppStatus]);

  // Ticker search debounce inside Tracked Stocks panel
  useEffect(() => {
    const q = tickerQuery.trim();
    if (!showTrackedPanel || q.length < 2) {
      setTickerResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setTickerSearching(true);
      try {
        const res = await fetch(`/api/market/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = (await res.json()) as { results?: SearchResultItem[] };
          setTickerResults((data.results || []).slice(0, 6));
        }
      } catch {
        setTickerResults([]);
      } finally {
        setTickerSearching(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [tickerQuery, showTrackedPanel]);

  const savedIdSet = useMemo(() => new Set(savedAlerts.map((a) => a.id)), [savedAlerts]);
  const savedById = useMemo(
    () => new Map(savedAlerts.map((a) => [a.id, a])),
    [savedAlerts]
  );

  const mergedAlerts = useMemo(() => {
    const live = feed?.alerts || [];
    const byId = new Map<string, CorporateAlertItem>();
    for (const item of [...uploadedAlerts, ...live]) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values());
  }, [uploadedAlerts, feed]);

  const visibleAlerts = useMemo(() => {
    if (activeTab === 'SAVED') return [];
    const q = searchQuery.trim().toLowerCase();
    return mergedAlerts.filter((item) => {
      if (scopeFilter === 'TRACKED' && totalTrackedCount > 0 && item.trackedReason === 'MARKET') {
        return false;
      }
      if (activeTab === 'EARNINGS' && item.category !== 'EARNINGS') return false;
      if (activeTab === 'ACTIONS' && item.category === 'EARNINGS') return false;
      if (q) {
        const hay = `${item.ticker} ${item.companyName} ${item.headline} ${item.sector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mergedAlerts, activeTab, scopeFilter, totalTrackedCount, searchQuery]);

  const buildNextPrefs = (patch: Partial<CorporateAlertPrefsDraft>): CorporateAlertPrefsDraft => ({
    autoSyncPortfolio: prefs.autoSyncPortfolio,
    autoSyncWatchlist: prefs.autoSyncWatchlist,
    customSymbols: prefs.customSymbols || [],
    mutedSymbols: prefs.mutedSymbols || [],
    enabledCategories: prefs.enabledCategories || DEFAULT_CORPORATE_ALERT_PREFS.enabledCategories,
    whatsappPhone: prefs.whatsappPhone || '',
    whatsappDeliveryMode: prefs.whatsappDeliveryMode || 'text',
    whatsappTemplateName: prefs.whatsappTemplateName || 'hello_world',
    autoDispatchWhatsApp: Boolean(prefs.autoDispatchWhatsApp),
    ...patch,
  });

  const handlePersistPrefs = async (patch: Partial<CorporateAlertPrefsDraft>, toast?: string) => {
    setPrefsSaving(true);
    try {
      await onSavePrefs(buildNextPrefs(patch));
      if (toast) {
        setFeedbackNotice({ tone: 'success', message: toast });
      }
    } catch (err) {
      setFeedbackNotice({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Unable to save alert preferences.',
      });
    } finally {
      setPrefsSaving(false);
    }
  };

  const handleAddCustomSymbol = async (rawSym: string) => {
    const clean = rawSym.trim().toUpperCase().replace(/[^A-Z0-9._&-]/g, '');
    if (!clean) return;
    const normalized = clean.endsWith('.NS') || clean.endsWith('.BO') ? clean : `${clean}.NS`;
    const nextCustom = Array.from(new Set([...(prefs.customSymbols || []), normalized])).slice(0, 50);
    const nextMuted = (prefs.mutedSymbols || []).filter((s) => s !== normalized);
    setTickerQuery('');
    setTickerResults([]);
    await handlePersistPrefs(
      { customSymbols: nextCustom, mutedSymbols: nextMuted },
      `Added ${normalized.replace(/\.(NS|BO)$/, '')} to your corporate alert list.`
    );
  };

  const handleRemoveCustomSymbol = async (sym: string) => {
    const nextCustom = (prefs.customSymbols || []).filter((s) => s !== sym);
    await handlePersistPrefs({ customSymbols: nextCustom });
  };

  const handleToggleCategory = async (cat: CorporateAlertCategory) => {
    const current = prefs.enabledCategories || DEFAULT_CORPORATE_ALERT_PREFS.enabledCategories;
    const exists = current.includes(cat);
    if (exists && current.length <= 1) {
      setFeedbackNotice({ tone: 'info', message: 'Keep at least one alert category active.' });
      return;
    }
    const next = exists ? current.filter((c) => c !== cat) : [...current, cat];
    await handlePersistPrefs({ enabledCategories: next });
  };

  const handleSaveWhatsAppForm = async () => {
    const digits = phoneDraft.replace(/[^\d]/g, '');
    if (digits && !/^[1-9]\d{7,14}$/.test(digits)) {
      setFeedbackNotice({
        tone: 'error',
        message: 'Enter a valid WhatsApp number with country code (e.g., 919876543210).',
      });
      return;
    }
    await handlePersistPrefs(
      {
        whatsappPhone: digits,
        whatsappDeliveryMode: deliveryModeDraft,
        whatsappTemplateName: templateNameDraft.trim() || 'hello_world',
        autoDispatchWhatsApp: autoDispatchDraft,
      },
      'WhatsApp Cloud API preferences saved.'
    );
  };

  const handleSummarizeAlert = async (alert: CorporateAlertItem) => {
    setSummarizingId(alert.id);
    try {
      const res = await apiFetch('/api/alerts/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alert }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Failed to generate AI filing brief.'));
      }
      const data = (await res.json()) as {
        alert?: CorporateAlertItem;
        aiPowered?: boolean;
        notice?: string;
        error?: string;
      };
      if (!data.alert) {
        throw new Error(data.error || 'Failed to generate AI filing brief.');
      }
      const updated = data.alert;
      setFeed((prev) =>
        prev
          ? {
              ...prev,
              alerts: prev.alerts.map((a) => (a.id === updated.id ? updated : a)),
            }
          : prev
      );
      setUploadedAlerts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setFeedbackNotice({
        tone: data.aiPowered ? 'success' : 'info',
        message:
          data.notice || `AI brief generated for ${updated.ticker}.`,
      });
    } catch (err) {
      setFeedbackNotice({
        tone: 'error',
        message: err instanceof Error ? err.message : 'AI summary failed.',
      });
    } finally {
      setSummarizingId(null);
    }
  };

  const handleDispatchWhatsApp = async (alert?: CorporateAlertItem | null) => {
    const targetPhone = (phoneDraft || prefs.whatsappPhone || '').replace(/[^\d]/g, '');
    if (!targetPhone) {
      setShowWhatsappPanel(true);
      setFeedbackNotice({
        tone: 'info',
        message: 'Enter your WhatsApp phone number (with country code, e.g. 9198XXXXXXXX) to send alerts.',
      });
      return;
    }

    if (alert) {
      setSendingAlertId(alert.id);
    } else {
      setSendingTest(true);
    }

    try {
      const res = await apiFetch('/api/alerts/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: targetPhone,
          alert: alert ?? null,
          isTest: !alert,
          deliveryMode: deliveryModeDraft,
          templateName: templateNameDraft.trim() || 'hello_world',
          useBeginnerCopy: isBeginner,
        }),
      });
      if (res.status === 401 || res.status === 429) {
        setFeedbackNotice({
          tone: 'error',
          message: await readApiError(res, 'WhatsApp dispatch failed.'),
        });
        return;
      }
      const result = (await res.json()) as WhatsAppDispatchResult;

      if (!res.ok || !result.ok) {
        setFeedbackNotice({
          tone: 'error',
          message: result.error || 'WhatsApp dispatch failed.',
        });
        if (result.formattedPreview) {
          setPreviewDispatch({
            title: alert ? `${alert.ticker} WhatsApp Alert` : 'WhatsApp Test Message',
            result,
          });
        }
        return;
      }

      if (result.status === 'DRY_RUN_PREVIEW') {
        setPreviewDispatch({
          title: alert ? `${alert.ticker} WhatsApp Preview` : 'WhatsApp Test Preview',
          result,
        });
        setFeedbackNotice({
          tone: 'info',
          message:
            'WhatsApp message preview ready. Add Meta Cloud API secrets in Settings > Secrets for live push delivery.',
        });
      } else {
        setFeedbackNotice({
          tone: 'success',
          message: alert
            ? `Dispatched ${alert.ticker} alert to WhatsApp (${result.messageId?.slice(0, 18) || 'queued'}).`
            : `Test alert sent via Meta WhatsApp Cloud API (${result.messageId?.slice(0, 18) || 'queued'}).`,
        });
        if (alert) {
          await onSaveAlert(alert, {
            status: 'SENT',
            messageId: result.messageId || '',
          });
        }
      }

      void fetchWhatsAppStatus();
    } catch (err) {
      setFeedbackNotice({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Unable to send WhatsApp message.',
      });
    } finally {
      setSendingAlertId(null);
      setSendingTest(false);
    }
  };

  const handleUploadFilingPdf = async (file: File) => {
    if (file.size > MAX_PDF_FILE_BYTES) {
      setFeedbackNotice({
        tone: 'error',
        message: 'Filing PDF must be 3 MB or smaller to fit serverless upload limits.',
      });
      return;
    }
    setPdfUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.readAsDataURL(file);
      });

      const res = await apiFetch('/api/alerts/analyze-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          base64Data,
          mimeType: file.type || 'application/pdf',
          hintSymbol: pdfHintSymbol.trim() || undefined,
        }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Could not extract filing summary.'));
      }
      const data = (await res.json()) as {
        alert?: CorporateAlertItem;
        aiPowered?: boolean;
        notice?: string;
        error?: string;
      };
      if (!data.alert) {
        throw new Error(data.error || 'Could not extract filing summary.');
      }

      setUploadedAlerts((prev) => [data.alert!, ...prev]);
      setActiveTab('ALL');
      setShowPdfPanel(false);
      setPdfHintSymbol('');
      setFeedbackNotice({
        tone: data.aiPowered ? 'success' : 'info',
        message:
          data.notice ||
          `Extracted structured brief for ${data.alert.ticker} from ${file.name}.`,
      });
    } catch (err) {
      setFeedbackNotice({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to parse filing PDF.',
      });
    } finally {
      setPdfUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyText = async (text: string, which: 'webhook' | 'preview') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'webhook') {
        setCopiedWebhook(true);
        window.setTimeout(() => setCopiedWebhook(false), 1800);
      } else {
        setCopiedPreview(true);
        window.setTimeout(() => setCopiedPreview(false), 1800);
      }
    } catch {
      // ignore clipboard denial
    }
  };

  const handleQuickAddFlagship = async () => {
    const starter = ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'ITC.NS'];
    await handlePersistPrefs(
      { customSymbols: Array.from(new Set([...(prefs.customSymbols || []), ...starter])) },
      'Added 5 Nifty 50 leaders to your alert list.'
    );
    setScopeFilter('TRACKED');
  };

  return (
    <div className="space-y-4">
      {/* Compact 1-Row Essentials Summary & Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-slate-700 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Corporate Alerts
            </span>
          </div>
          <span className="text-slate-200 hidden sm:inline">|</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 font-mono-tabular">
            <span>
              Tracking <strong className="text-slate-900">{totalTrackedCount}</strong> stocks
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              Earnings <strong className="text-slate-900">{feed?.counts.earnings ?? 0}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              Actions <strong className="text-slate-900">{feed?.counts.actions ?? 0}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span
              className={
                waStatus?.configured
                  ? 'text-emerald-700 font-medium'
                  : 'text-amber-700 font-medium'
              }
            >
              WhatsApp: {waStatus?.configured ? 'Connected' : 'Setup Needed'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowWhatsappPanel((prev) => !prev);
              setShowPdfPanel(false);
              setShowTrackedPanel(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showWhatsappPanel
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            WhatsApp Setup
            {showWhatsappPanel ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowPdfPanel((prev) => !prev);
              setShowWhatsappPanel(false);
              setShowTrackedPanel(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showPdfPanel
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Summarize PDF
          </button>

          <button
            type="button"
            onClick={() => {
              setShowTrackedPanel((prev) => !prev);
              setShowWhatsappPanel(false);
              setShowPdfPanel(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showTrackedPanel
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Tracked Stocks
          </button>

          <button
            type="button"
            onClick={() => void fetchFeed(true)}
            disabled={feedLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {feedLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Refresh
          </button>
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {feedbackNotice && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border text-xs ${
            feedbackNotice.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedbackNotice.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <span>{feedbackNotice.message}</span>
          <button
            type="button"
            onClick={() => setFeedbackNotice(null)}
            className="p-0.5 text-current opacity-70 hover:opacity-100 shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Expandable Panel A: WhatsApp Cloud API Setup Guide & Webhook Console */}
      {showWhatsappPanel && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                WhatsApp Cloud API Integration &amp; Webhook Setup
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Deliver Tijori-style 20-second earnings and dividend briefs directly to WhatsApp using Meta&apos;s official Graph API.
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                waStatus?.configured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {waStatus?.configured
                ? `Connected · Graph ${waStatus.graphApiVersion}`
                : 'Awaiting Server Secrets'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-3 border-t border-slate-100">
            {/* Left Column: Recipient Settings & Live Test Send */}
            <div className="space-y-4">
              <div className="text-xs font-semibold text-slate-900">
                1. Your WhatsApp Delivery Preferences
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Recipient WhatsApp Number (with country code)
                  </label>
                  <input
                    type="tel"
                    value={phoneDraft}
                    onChange={(e) => setPhoneDraft(e.target.value)}
                    placeholder="e.g. 919876543210"
                    className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Digits only with country code (91 for India). Stored privately in your profile{isGuestMode ? ' (local session)' : ' (Firestore)'}.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Message Format
                    </label>
                    <select
                      value={deliveryModeDraft}
                      onChange={(e) =>
                        setDeliveryModeDraft(e.target.value === 'template' ? 'template' : 'text')
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-slate-400"
                    >
                      <option value="text">Rich Text Alert (24h window)</option>
                      <option value="template">Approved Meta Template</option>
                    </select>
                  </div>

                  {deliveryModeDraft === 'template' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Meta Template Name
                      </label>
                      <input
                        type="text"
                        value={templateNameDraft}
                        onChange={(e) => setTemplateNameDraft(e.target.value)}
                        placeholder="hello_world"
                        className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                      />
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoDispatchDraft}
                    onChange={(e) => setAutoDispatchDraft(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>
                    Automatically mark new tracked alerts for WhatsApp push (when Meta secrets are active)
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSaveWhatsAppForm()}
                    disabled={prefsSaving}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {prefsSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    Save Preferences
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDispatchWhatsApp(null)}
                    disabled={sendingTest}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {sendingTest ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    {waStatus?.configured ? 'Send Live Test Alert' : 'Preview Test Alert'}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Meta Cloud API Webhook Setup Guide */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">
                  2. Meta Cloud API Webhook Configuration
                </span>
                <button
                  type="button"
                  onClick={() => void fetchWhatsAppStatus()}
                  disabled={waStatusLoading}
                  className="text-[11px] font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  {waStatusLoading ? 'Checking...' : 'Re-check Status'}
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-600">
                  Webhook Callback URL (paste in Meta App Dashboard → WhatsApp → Configuration)
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg text-slate-800">
                    {waStatus?.webhookUrl || '/api/webhooks/whatsapp'}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(waStatus?.webhookUrl || '', 'webhook')
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {copiedWebhook ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedWebhook ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-600">
                  Server Environment Secrets (configure in AI Studio Settings → Secrets)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                  {[
                    'WHATSAPP_ACCESS_TOKEN',
                    'WHATSAPP_PHONE_NUMBER_ID',
                    'WHATSAPP_WEBHOOK_VERIFY_TOKEN',
                    'WHATSAPP_APP_SECRET',
                  ].map((envName) => {
                    const missing = waStatus?.missingEnvVars?.includes(envName) ?? true;
                    return (
                      <div
                        key={envName}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 rounded-md"
                      >
                        <span className="truncate text-slate-700">{envName}</span>
                        <span
                          className={`shrink-0 font-semibold ${
                            missing ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {missing ? 'Missing' : 'Set'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <ol className="text-[11px] text-slate-600 space-y-1 list-decimal list-inside">
                <li>
                  In Meta for Developers, create a Business App and add the <strong>WhatsApp</strong> product.
                </li>
                <li>
                  Add the 4 secrets above in <strong>Settings → Secrets</strong> (tokens stay strictly on the server).
                </li>
                <li>
                  Paste the Callback URL above into Meta Webhooks, enter your <code>WHATSAPP_WEBHOOK_VERIFY_TOKEN</code>, and subscribe to <strong>messages</strong>.
                </li>
                <li>
                  Incoming Meta events are verified automatically via raw-body <code>X-Hub-Signature-256</code> HMAC checks.
                </li>
              </ol>
            </div>
          </div>

          {/* Live Webhook & Dispatch Activity Log */}
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Recent Webhook &amp; Dispatch Activity
              </span>
              <span className="text-[11px] text-slate-500 font-mono-tabular">
                {waStatus?.recentEvents.length ?? 0} events
              </span>
            </div>
            {waStatus && waStatus.recentEvents.length > 0 ? (
              <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
                {waStatus.recentEvents.slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-slate-800">{ev.status}</span>
                      <span className="text-slate-300 mx-1.5">·</span>
                      <span className="text-slate-600">{ev.summary}</span>
                    </div>
                    <div className="text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap shrink-0">
                      {ev.recipientOrSender} · {formatRelativeDate(ev.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                No WhatsApp dispatches or webhook receipts recorded yet. Send a test alert or verify your webhook in Meta Dashboard.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Expandable Panel B: Instant Exchange Filing PDF AI Brief */}
      {showPdfPanel && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Instant Exchange Filing PDF Brief
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload any BSE/NSE quarterly results PDF or dividend/split notice to extract Revenue, EBITDA, PAT, or Ex-Dates into a WhatsApp-ready brief.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPdfPanel(false)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Close PDF brief drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-end gap-3 pt-1">
            <div className="w-full sm:w-56">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Stock Ticker Hint (optional)
              </label>
              <input
                type="text"
                value={pdfHintSymbol}
                onChange={(e) => setPdfHintSymbol(e.target.value)}
                placeholder="e.g. RELIANCE, TCS"
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadFilingPdf(file);
              }}
            />

            <button
              type="button"
              disabled={pdfUploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {pdfUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              {pdfUploading ? 'Extracting Filing...' : 'Choose Filing PDF (Max 12 MB)'}
            </button>
          </div>
        </div>
      )}

      {/* Expandable Panel C: Auto-Sync & Custom Alert List Manager */}
      {showTrackedPanel && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Tracked Stocks &amp; Event Subscriptions
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-sync your Stoxify holdings and watchlist, add custom tickers, and choose which corporate events appear.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTrackedPanel(false)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Close tracked stocks drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-900">Auto-Sync Sources</div>
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.autoSyncPortfolio}
                    onChange={(e) =>
                      void handlePersistPrefs({ autoSyncPortfolio: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>
                    Equity Holdings (<strong className="font-mono-tabular">{portfolioSymbols.length}</strong>)
                  </span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.autoSyncWatchlist}
                    onChange={(e) =>
                      void handlePersistPrefs({ autoSyncWatchlist: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>
                    Watchlist (<strong className="font-mono-tabular">{watchlistSymbols.length}</strong>)
                  </span>
                </label>
              </div>

              <div className="pt-1">
                <div className="text-xs font-semibold text-slate-900 mb-2">
                  Event Categories
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    ['EARNINGS', 'DIVIDEND', 'SPLIT', 'BONUS', 'BUYBACK'] as CorporateAlertCategory[]
                  ).map((cat) => {
                    const active = (
                      prefs.enabledCategories || DEFAULT_CORPORATE_ALERT_PREFS.enabledCategories
                    ).includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => void handleToggleCategory(cat)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {isBeginner ? CATEGORY_META[cat].beginnerLabel : CATEGORY_META[cat].label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-900">
                Add Custom NSE/BSE Stock to Alerts
              </div>
              <div className="relative">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={tickerQuery}
                      onChange={(e) => setTickerQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && tickerQuery.trim()) {
                          e.preventDefault();
                          void handleAddCustomSymbol(tickerQuery);
                        }
                      }}
                      placeholder="Search NSE/BSE ticker (e.g. TATAMOTORS, TITAN)..."
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddCustomSymbol(tickerQuery)}
                    disabled={!tickerQuery.trim() || prefsSaving}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Track
                  </button>
                </div>

                {tickerResults.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-sm divide-y divide-slate-100">
                    {tickerResults.map((item) => (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => void handleAddCustomSymbol(item.symbol)}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-900 font-mono-tabular">
                          {item.ticker}
                        </span>
                        <span className="text-slate-500 truncate flex-1">{item.name}</span>
                        <span className="text-[11px] text-slate-400 shrink-0">{item.exchange}</span>
                      </button>
                    ))}
                  </div>
                )}
                {tickerSearching && (
                  <div className="text-[11px] text-slate-400 mt-1">Searching NSE/BSE catalog...</div>
                )}
              </div>

              {(prefs.customSymbols || []).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {(prefs.customSymbols || []).map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => void handleRemoveCustomSymbol(sym)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono-tabular text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors"
                      title="Remove from custom alerts"
                    >
                      <span>{sym.replace(/\.(NS|BO)$/, '')}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Formatted WhatsApp Preview Card (Shown when previewing before Meta secrets are set) */}
      {previewDispatch && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900">{previewDispatch.title}</div>
              <div className="text-[11px] text-slate-500">
                Exact WhatsApp Cloud API payload preview · Add Meta secrets in Settings → Secrets for automatic live push
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void handleCopyText(previewDispatch.result.formattedPreview, 'preview')
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                {copiedPreview ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedPreview ? 'Copied' : 'Copy Text'}
              </button>
              <button
                type="button"
                onClick={() => setPreviewDispatch(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
                aria-label="Close WhatsApp preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <pre className="p-3.5 bg-emerald-50/60 border border-emerald-200/70 rounded-lg text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
            {previewDispatch.result.formattedPreview}
          </pre>
        </div>
      )}

      {/* Segmented Category Tabs + Scope Switch + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { key: 'ALL', label: 'All Alerts' },
                { key: 'EARNINGS', label: isBeginner ? 'Quarterly Results' : 'Earnings' },
                { key: 'ACTIONS', label: 'Dividends & Splits' },
                { key: 'SAVED', label: `Saved (${savedAlerts.length})` },
              ] as Array<{ key: AlertsFilterTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab !== 'SAVED' && totalTrackedCount > 0 && (
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setScopeFilter('TRACKED')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scopeFilter === 'TRACKED'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Stocks ({feed?.counts.trackedMatches ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter('ALL_MARKET')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scopeFilter === 'ALL_MARKET'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Market
              </button>
            </div>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter ticker or headline..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          />
        </div>
      </div>

      {/* Zero-Tracked Quick Starter Banner */}
      {totalTrackedCount === 0 && activeTab !== 'SAVED' && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Showing Indian market highlights because your portfolio, watchlist, and custom alert list are empty.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleQuickAddFlagship()}
              className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Track Top 5 Nifty Leaders
            </button>
            <button
              type="button"
              onClick={() => setShowTrackedPanel(true)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Add Custom Stocks
            </button>
          </div>
        </div>
      )}

      {/* Error State */}
      {feedError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800">
          <span>{feedError}</span>
          <button
            type="button"
            onClick={() => void fetchFeed(true)}
            className="px-3 py-1 bg-white border border-red-200 rounded-md font-medium hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Saved Alerts Tab */}
      {activeTab === 'SAVED' ? (
        savedAlerts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Bookmark className="w-6 h-6 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">No saved corporate alerts yet</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Bookmark any earnings result, dividend notice, or WhatsApp-dispatched filing from the live feed to keep it synced here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {savedAlerts.map((saved) => (
              <div
                key={saved.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-bold font-mono-tabular text-slate-900 text-sm">
                      {saved.ticker}
                    </span>
                    <span>{saved.companyName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{CATEGORY_META[saved.category]?.shortLabel || saved.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {formatRelativeDate(saved.publishedAt)}
                    </span>
                    {saved.whatsappStatus !== 'NONE' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 font-medium">
                          WhatsApp {saved.whatsappStatus}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChart(saved.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      <LineChart className="w-3.5 h-3.5" />
                      Chart
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSavedAlert(saved.id)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-red-700 whitespace-nowrap shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <div className="text-sm font-semibold text-slate-900">{saved.headline}</div>
                {saved.keyMetricText && (
                  <div className="text-xs font-mono-tabular text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
                    {saved.keyMetricText}
                  </div>
                )}
                <p className="text-xs text-slate-600 leading-relaxed">{saved.summary}</p>
              </div>
            ))}
          </div>
        )
      ) : feedLoading && mergedAlerts.length === 0 ? (
        /* Structured Loading Skeletons */
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 animate-pulse"
            >
              <div className="h-4 w-56 bg-slate-100 rounded" />
              <div className="h-4 w-3/4 bg-slate-100 rounded" />
              <div className="h-14 w-full bg-slate-50 rounded-lg" />
              <div className="h-3 w-2/3 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : visibleAlerts.length === 0 ? (
        /* Clean Empty State */
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Bell className="w-6 h-6 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">
            No matching filings in this filter
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {scopeFilter === 'TRACKED'
              ? 'None of your currently tracked stocks have announcements in this category right now. Switch to All Market or upload a BSE/NSE filing PDF.'
              : 'Try clearing your search filter or refreshing live exchange feeds.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {scopeFilter === 'TRACKED' && (
              <button
                type="button"
                onClick={() => setScopeFilter('ALL_MARKET')}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Show All Market Alerts
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPdfPanel(true)}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Summarize Filing PDF
            </button>
          </div>
        </div>
      ) : (
        /* Single-Elevation Tijori-Style Alert Cards */
        <div className="space-y-3">
          {visibleAlerts.map((alert) => {
            const isSaved = savedIdSet.has(alert.id);
            const savedMeta = savedById.get(alert.id);
            const impactText =
              alert.impact === 'POSITIVE'
                ? isBeginner
                  ? 'Good News'
                  : 'Positive'
                : alert.impact === 'NEGATIVE'
                ? isBeginner
                  ? 'Watch Carefully'
                  : 'Negative'
                : 'Neutral';
            const impactColor =
              alert.impact === 'POSITIVE'
                ? 'text-emerald-700'
                : alert.impact === 'NEGATIVE'
                ? 'text-red-700'
                : 'text-slate-600';

            const trackedText =
              alert.trackedReason === 'HOLDING'
                ? 'In Your Holdings'
                : alert.trackedReason === 'WATCHLIST'
                ? 'On Watchlist'
                : alert.trackedReason === 'CUSTOM'
                ? 'Custom Alert'
                : 'Market Feed';

            return (
              <article
                key={alert.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
              >
                {/* Clean Unboxed Metadata Header Line (Zero Static Pills) */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 min-w-0">
                    <span className="text-sm font-bold font-mono-tabular text-slate-900">
                      {alert.ticker}
                    </span>
                    <span className="text-slate-700 font-medium truncate max-w-[220px]">
                      {alert.companyName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-700">
                      {isBeginner
                        ? CATEGORY_META[alert.category].beginnerLabel
                        : CATEGORY_META[alert.category].shortLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{trackedText}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {formatRelativeDate(alert.publishedAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs shrink-0">
                    <span className={`font-semibold ${impactColor}`}>{impactText}</span>
                    {alert.aiSummarized && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-500 font-medium">AI Brief</span>
                      </>
                    )}
                    {savedMeta && savedMeta.whatsappStatus !== 'NONE' && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          WhatsApp {savedMeta.whatsappStatus}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Headline */}
                <h3 className="text-[15px] font-semibold text-slate-900 leading-snug">
                  {alert.headline}
                </h3>

                {/* Structured Metric Strip — Earnings Scorecard */}
                {alert.earningsMetrics && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-lg px-4 py-3">
                    <div>
                      <div className="text-[11px] text-slate-500">Revenue</div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {formatCroreValue(alert.earningsMetrics.revenueCr)}
                      </div>
                      {alert.earningsMetrics.revenueYoYPct !== null && (
                        <div
                          className={`text-[11px] font-mono-tabular font-medium ${
                            alert.earningsMetrics.revenueYoYPct >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }`}
                        >
                          {formatSignedDelta(alert.earningsMetrics.revenueYoYPct)}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">EBITDA / Margin</div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {alert.earningsMetrics.ebitdaMarginPct !== null
                          ? `${alert.earningsMetrics.ebitdaMarginPct.toFixed(1)}%`
                          : formatCroreValue(alert.earningsMetrics.ebitdaCr)}
                      </div>
                      {alert.earningsMetrics.ebitdaCr !== null &&
                        alert.earningsMetrics.ebitdaMarginPct !== null && (
                          <div className="text-[11px] font-mono-tabular text-slate-500">
                            {formatCroreValue(alert.earningsMetrics.ebitdaCr)}
                          </div>
                        )}
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">Net Profit (PAT)</div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {formatCroreValue(alert.earningsMetrics.patCr)}
                      </div>
                      {alert.earningsMetrics.patYoYPct !== null && (
                        <div
                          className={`text-[11px] font-mono-tabular font-medium ${
                            alert.earningsMetrics.patYoYPct >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }`}
                        >
                          {formatSignedDelta(alert.earningsMetrics.patYoYPct)}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">Period / EPS</div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {alert.earningsMetrics.eps !== null
                          ? `₹${alert.earningsMetrics.eps.toFixed(2)}`
                          : alert.earningsMetrics.periodLabel}
                      </div>
                      {alert.earningsMetrics.eps !== null && (
                        <div className="text-[11px] text-slate-500 truncate">
                          {alert.earningsMetrics.periodLabel}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Structured Metric Strip — Corporate Action (Dividend / Split / Bonus / Buyback) */}
                {alert.actionMetrics && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-lg px-4 py-3">
                    <div>
                      <div className="text-[11px] text-slate-500">Corporate Action</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        {alert.actionMetrics.actionLabel}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">Payout / Ratio</div>
                      <div className="text-sm font-bold font-mono-tabular text-emerald-700 mt-0.5">
                        {alert.actionMetrics.amountOrRatio}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">Ex-Date</div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {alert.actionMetrics.exDate || 'Check Filing'}
                      </div>
                      {alert.actionMetrics.daysUntilExDate !== null &&
                        alert.actionMetrics.daysUntilExDate >= 0 && (
                          <div className="text-[11px] font-mono-tabular text-amber-700 font-medium">
                            In {alert.actionMetrics.daysUntilExDate}d
                          </div>
                        )}
                    </div>

                    <div>
                      <div className="text-[11px] text-slate-500">
                        {alert.actionMetrics.yieldPct !== null ? 'Est. Payout Yield' : 'Record Date'}
                      </div>
                      <div className="text-sm font-bold font-mono-tabular text-slate-900 mt-0.5">
                        {alert.actionMetrics.yieldPct !== null
                          ? `${alert.actionMetrics.yieldPct.toFixed(2)}%`
                          : alert.actionMetrics.recordDate || '—'}
                      </div>
                    </div>
                  </div>
                )}

                {/* Adaptive Beginner / Pro Summary + Key Takeaways */}
                <div className="space-y-2">
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {isBeginner ? alert.beginnerSummary : alert.proSummary}
                  </p>
                  {alert.highlights.length > 0 && (
                    <ul className="space-y-1 text-xs text-slate-600 list-disc list-inside">
                      {alert.highlights.slice(0, 3).map((point, idx) => (
                        <li key={idx}>{point}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Single-Line Action Footer */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDispatchWhatsApp(alert)}
                      disabled={sendingAlertId === alert.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {sendingAlertId === alert.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {waStatus?.configured ? 'Send to WhatsApp' : 'WhatsApp Preview'}
                    </button>

                    {!alert.aiSummarized && (
                      <button
                        type="button"
                        onClick={() => void handleSummarizeAlert(alert)}
                        disabled={summarizingId === alert.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        {summarizingId === alert.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        AI Brief
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        isSaved
                          ? void onDeleteSavedAlert(alert.id)
                          : void onSaveAlert(alert)
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        isSaved
                          ? 'bg-slate-100 text-slate-900 border-slate-300'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="w-3.5 h-3.5" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" />
                      )}
                      {isSaved ? 'Saved' : 'Save'}
                    </button>
                  </div>

                  <div className="flex items-center gap-3 text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChart(alert.symbol)}
                      className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0"
                    >
                      <LineChart className="w-3.5 h-3.5" />
                      Open Chart
                    </button>
                    {alert.filingUrl && (
                      <a
                        href={alert.filingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
                      >
                        Filing
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export { buildKeyMetricSummary };
