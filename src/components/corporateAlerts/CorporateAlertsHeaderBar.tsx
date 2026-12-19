import { useRef } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Loader2,
  MessageSquare,
  RefreshCw,
  Settings2,
  Upload,
  X,
} from 'lucide-react';
import type { WhatsAppDispatchResult } from '../../types/market';

export interface FeedbackNotice {
  tone: 'success' | 'info' | 'error';
  message: string;
}

export interface PreviewDispatchState {
  title: string;
  result: WhatsAppDispatchResult;
}

interface CorporateAlertsHeaderBarProps {
  totalTrackedCount: number;
  earningsCount: number;
  actionsCount: number;
  whatsappConfigured: boolean;
  showWhatsappPanel: boolean;
  showPdfPanel: boolean;
  showTrackedPanel: boolean;
  feedLoading: boolean;
  onToggleWhatsappPanel: () => void;
  onTogglePdfPanel: () => void;
  onToggleTrackedPanel: () => void;
  onRefreshFeed: () => void;
  feedbackNotice: FeedbackNotice | null;
  onDismissFeedback: () => void;
}

export function CorporateAlertsHeaderBar({
  totalTrackedCount,
  earningsCount,
  actionsCount,
  whatsappConfigured,
  showWhatsappPanel,
  showPdfPanel,
  showTrackedPanel,
  feedLoading,
  onToggleWhatsappPanel,
  onTogglePdfPanel,
  onToggleTrackedPanel,
  onRefreshFeed,
  feedbackNotice,
  onDismissFeedback,
}: CorporateAlertsHeaderBarProps) {
  return (
    <>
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
              Earnings <strong className="text-slate-900">{earningsCount}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>
              Actions <strong className="text-slate-900">{actionsCount}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span
              className={
                whatsappConfigured ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'
              }
            >
              WhatsApp: {whatsappConfigured ? 'Connected' : 'Setup Needed'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleWhatsappPanel}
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
            onClick={onTogglePdfPanel}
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
            onClick={onToggleTrackedPanel}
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
            onClick={onRefreshFeed}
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
            onClick={onDismissFeedback}
            className="p-0.5 text-current opacity-70 hover:opacity-100 shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}

interface FilingPdfBriefDrawerProps {
  pdfHintSymbol: string;
  onChangePdfHintSymbol: (val: string) => void;
  pdfUploading: boolean;
  onUploadFile: (file: File) => Promise<void>;
  onClose: () => void;
}

export function FilingPdfBriefDrawer({
  pdfHintSymbol,
  onChangePdfHintSymbol,
  pdfUploading,
  onUploadFile,
  onClose,
}: FilingPdfBriefDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Instant Exchange Filing PDF Brief
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload any BSE/NSE quarterly results PDF or dividend/split notice to extract Revenue,
            EBITDA, PAT, or Ex-Dates into a WhatsApp-ready brief.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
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
            onChange={(e) => onChangePdfHintSymbol(e.target.value)}
            placeholder="e.g. RELIANCE, TCS"
            className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          />
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf,.txt"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              await onUploadFile(file);
              if (fileInputRef.current) fileInputRef.current.value = '';
            }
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
  );
}

interface WhatsAppPreviewCardProps {
  previewDispatch: PreviewDispatchState;
  copiedPreview: boolean;
  onCopyPreview: (text: string) => void;
  onClose: () => void;
}

export function WhatsAppPreviewCard({
  previewDispatch,
  copiedPreview,
  onCopyPreview,
  onClose,
}: WhatsAppPreviewCardProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-900">{previewDispatch.title}</div>
          <div className="text-[11px] text-slate-500">
            Exact WhatsApp Cloud API payload preview · Add Meta secrets in Settings → Secrets for
            automatic live push
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onCopyPreview(previewDispatch.result.formattedPreview)}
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
            onClick={onClose}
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
  );
}
