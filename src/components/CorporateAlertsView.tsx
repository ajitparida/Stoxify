import { useCallback, useEffect, useMemo, useState } from 'react';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { apiFetch, readApiError } from '../utils/apiClient';
import { MAX_PDF_FILE_BYTES } from '../utils/imageCompress';
import type {
  CorporateAlertCategory,
  CorporateAlertItem,
  CorporateAlertPrefsRecord,
  CorporateAlertsFeedResponse,
  SavedCorporateAlertRecord,
  WhatsAppConfigStatusResponse,
  WhatsAppDispatchResult,
} from '../types/market';
import {
  buildKeyMetricSummary,
  DEFAULT_CORPORATE_ALERT_PREFS,
  type CorporateAlertPrefsDraft,
} from './corporateAlerts/corporateAlertsHelpers';
import { WhatsAppSetupPanel } from './corporateAlerts/WhatsAppSetupPanel';
import { TrackedStocksDrawer } from './corporateAlerts/TrackedStocksDrawer';
import {
  CorporateAlertsHeaderBar,
  FilingPdfBriefDrawer,
  WhatsAppPreviewCard,
  type FeedbackNotice,
  type PreviewDispatchState,
} from './corporateAlerts/CorporateAlertsHeaderBar';
import {
  CorporateAlertsFeedSection,
  type AlertsFilterTab,
} from './corporateAlerts/CorporateAlertsFeedSection';

export { buildKeyMetricSummary, DEFAULT_CORPORATE_ALERT_PREFS, type CorporateAlertPrefsDraft };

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
  const [feedbackNotice, setFeedbackNotice] = useState<FeedbackNotice | null>(null);
  const [previewDispatch, setPreviewDispatch] = useState<PreviewDispatchState | null>(null);
  const [copiedPreview, setCopiedPreview] = useState(false);

  // Filing PDF uploader state
  const [pdfHintSymbol, setPdfHintSymbol] = useState('');
  const [pdfUploading, setPdfUploading] = useState(false);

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
      const res = await apiFetch('/api/alerts/whatsapp/status');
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
        const res = await apiFetch('/api/alerts/feed', {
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
          throw new Error(await readApiError(res, 'Unable to load live exchange filings.'));
        }
        const data = (await res.json()) as CorporateAlertsFeedResponse;
        setFeed(data);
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

  const savedIdSet = useMemo(() => new Set(savedAlerts.map((a) => a.id)), [savedAlerts]);
  const savedById = useMemo(() => new Map(savedAlerts.map((a) => [a.id, a])), [savedAlerts]);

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
        const hay =
          `${item.ticker} ${item.companyName} ${item.headline} ${item.sector}`.toLowerCase();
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
    const nextCustom = Array.from(new Set([...(prefs.customSymbols || []), normalized])).slice(
      0,
      50
    );
    const nextMuted = (prefs.mutedSymbols || []).filter((s) => s !== normalized);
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
        message: data.notice || `AI brief generated for ${updated.ticker}.`,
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
        message:
          'Enter your WhatsApp phone number (with country code, e.g. 9198XXXXXXXX) to send alerts.',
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
          data.notice || `Extracted structured brief for ${data.alert.ticker} from ${file.name}.`,
      });
    } catch (err) {
      setFeedbackNotice({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to parse filing PDF.',
      });
    } finally {
      setPdfUploading(false);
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
      <CorporateAlertsHeaderBar
        totalTrackedCount={totalTrackedCount}
        earningsCount={feed?.counts.earnings ?? 0}
        actionsCount={feed?.counts.actions ?? 0}
        whatsappConfigured={Boolean(waStatus?.configured)}
        showWhatsappPanel={showWhatsappPanel}
        showPdfPanel={showPdfPanel}
        showTrackedPanel={showTrackedPanel}
        feedLoading={feedLoading}
        onToggleWhatsappPanel={() => {
          setShowWhatsappPanel((prev) => !prev);
          setShowPdfPanel(false);
          setShowTrackedPanel(false);
        }}
        onTogglePdfPanel={() => {
          setShowPdfPanel((prev) => !prev);
          setShowWhatsappPanel(false);
          setShowTrackedPanel(false);
        }}
        onToggleTrackedPanel={() => {
          setShowTrackedPanel((prev) => !prev);
          setShowWhatsappPanel(false);
          setShowPdfPanel(false);
        }}
        onRefreshFeed={() => void fetchFeed(true)}
        feedbackNotice={feedbackNotice}
        onDismissFeedback={() => setFeedbackNotice(null)}
      />

      {/* Expandable Panel A: WhatsApp Cloud API Setup Guide & Webhook Console */}
      {showWhatsappPanel && (
        <WhatsAppSetupPanel
          isGuestMode={isGuestMode}
          waStatus={waStatus}
          waStatusLoading={waStatusLoading}
          phoneDraft={phoneDraft}
          onChangePhoneDraft={setPhoneDraft}
          deliveryModeDraft={deliveryModeDraft}
          onChangeDeliveryModeDraft={setDeliveryModeDraft}
          templateNameDraft={templateNameDraft}
          onChangeTemplateNameDraft={setTemplateNameDraft}
          autoDispatchDraft={autoDispatchDraft}
          onChangeAutoDispatchDraft={setAutoDispatchDraft}
          prefsSaving={prefsSaving}
          sendingTest={sendingTest}
          copiedWebhook={copiedWebhook}
          onSaveWhatsAppForm={handleSaveWhatsAppForm}
          onSendTestAlert={() => handleDispatchWhatsApp(null)}
          onRefreshStatus={fetchWhatsAppStatus}
          onCopyWebhook={(url) => handleCopyText(url, 'webhook')}
        />
      )}

      {/* Expandable Panel B: Instant Exchange Filing PDF AI Brief */}
      {showPdfPanel && (
        <FilingPdfBriefDrawer
          pdfHintSymbol={pdfHintSymbol}
          onChangePdfHintSymbol={setPdfHintSymbol}
          pdfUploading={pdfUploading}
          onUploadFile={handleUploadFilingPdf}
          onClose={() => setShowPdfPanel(false)}
        />
      )}

      {/* Expandable Panel C: Auto-Sync & Custom Alert List Manager */}
      {showTrackedPanel && (
        <TrackedStocksDrawer
          prefs={prefs}
          portfolioCount={portfolioSymbols.length}
          watchlistCount={watchlistSymbols.length}
          isBeginner={isBeginner}
          prefsSaving={prefsSaving}
          onPersistPrefs={handlePersistPrefs}
          onToggleCategory={handleToggleCategory}
          onAddCustomSymbol={handleAddCustomSymbol}
          onRemoveCustomSymbol={handleRemoveCustomSymbol}
          onClose={() => setShowTrackedPanel(false)}
        />
      )}

      {/* Formatted WhatsApp Preview Card */}
      {previewDispatch && (
        <WhatsAppPreviewCard
          previewDispatch={previewDispatch}
          copiedPreview={copiedPreview}
          onCopyPreview={(text) => void handleCopyText(text, 'preview')}
          onClose={() => setPreviewDispatch(null)}
        />
      )}

      <CorporateAlertsFeedSection
        activeTab={activeTab}
        onChangeActiveTab={setActiveTab}
        scopeFilter={scopeFilter}
        onChangeScopeFilter={setScopeFilter}
        searchQuery={searchQuery}
        onChangeSearchQuery={setSearchQuery}
        totalTrackedCount={totalTrackedCount}
        trackedMatchesCount={feed?.counts.trackedMatches ?? 0}
        savedAlerts={savedAlerts}
        savedIdSet={savedIdSet}
        savedById={savedById}
        mergedAlertsCount={mergedAlerts.length}
        visibleAlerts={visibleAlerts}
        feedLoading={feedLoading}
        feedError={feedError}
        isBeginner={isBeginner}
        whatsappConfigured={Boolean(waStatus?.configured)}
        sendingAlertId={sendingAlertId}
        summarizingId={summarizingId}
        onRetryFeed={() => void fetchFeed(true)}
        onQuickAddFlagship={() => void handleQuickAddFlagship()}
        onOpenTrackedPanel={() => setShowTrackedPanel(true)}
        onOpenPdfPanel={() => setShowPdfPanel(true)}
        onDispatchWhatsApp={handleDispatchWhatsApp}
        onSummarizeAlert={handleSummarizeAlert}
        onSaveAlert={onSaveAlert}
        onDeleteSavedAlert={onDeleteSavedAlert}
        onOpenChart={onOpenChart}
      />
    </div>
  );
}
