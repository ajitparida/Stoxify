import { Check, Copy, Loader2, Send } from 'lucide-react';
import type { WhatsAppConfigStatusResponse } from '../../types/market';
import { formatRelativeDate } from './corporateAlertsHelpers';

interface WhatsAppSetupPanelProps {
  isGuestMode: boolean;
  waStatus: WhatsAppConfigStatusResponse | null;
  waStatusLoading: boolean;
  phoneDraft: string;
  onChangePhoneDraft: (val: string) => void;
  deliveryModeDraft: 'text' | 'template';
  onChangeDeliveryModeDraft: (val: 'text' | 'template') => void;
  templateNameDraft: string;
  onChangeTemplateNameDraft: (val: string) => void;
  autoDispatchDraft: boolean;
  onChangeAutoDispatchDraft: (val: boolean) => void;
  prefsSaving: boolean;
  sendingTest: boolean;
  copiedWebhook: boolean;
  onSaveWhatsAppForm: () => Promise<void>;
  onSendTestAlert: () => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onCopyWebhook: (url: string) => Promise<void>;
}

export function WhatsAppSetupPanel({
  isGuestMode,
  waStatus,
  waStatusLoading,
  phoneDraft,
  onChangePhoneDraft,
  deliveryModeDraft,
  onChangeDeliveryModeDraft,
  templateNameDraft,
  onChangeTemplateNameDraft,
  autoDispatchDraft,
  onChangeAutoDispatchDraft,
  prefsSaving,
  sendingTest,
  copiedWebhook,
  onSaveWhatsAppForm,
  onSendTestAlert,
  onRefreshStatus,
  onCopyWebhook,
}: WhatsAppSetupPanelProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            WhatsApp Cloud API Integration &amp; Webhook Setup
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Deliver Tijori-style 20-second earnings and dividend briefs directly to WhatsApp using
            Meta&apos;s official Graph API.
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
                onChange={(e) => onChangePhoneDraft(e.target.value)}
                placeholder="e.g. 919876543210"
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Digits only with country code (91 for India). Stored privately in your profile
                {isGuestMode ? ' (local session)' : ' (Firestore)'}.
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
                    onChangeDeliveryModeDraft(e.target.value === 'template' ? 'template' : 'text')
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
                    onChange={(e) => onChangeTemplateNameDraft(e.target.value)}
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
                onChange={(e) => onChangeAutoDispatchDraft(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>
                Automatically mark new tracked alerts for WhatsApp push (when Meta secrets are
                active)
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void onSaveWhatsAppForm()}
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
                onClick={() => void onSendTestAlert()}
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
              onClick={() => void onRefreshStatus()}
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
                onClick={() => void onCopyWebhook(waStatus?.webhookUrl || '')}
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
              In Meta for Developers, create a Business App and add the <strong>WhatsApp</strong>{' '}
              product.
            </li>
            <li>
              Add the 4 secrets above in <strong>Settings → Secrets</strong> (tokens stay strictly
              on the server).
            </li>
            <li>
              Paste the Callback URL above into Meta Webhooks, enter your{' '}
              <code>WHATSAPP_WEBHOOK_VERIFY_TOKEN</code>, and subscribe to <strong>messages</strong>
              .
            </li>
            <li>
              Incoming Meta events are verified automatically via raw-body{' '}
              <code>X-Hub-Signature-256</code> HMAC checks.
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
            No WhatsApp dispatches or webhook receipts recorded yet. Send a test alert or verify
            your webhook in Meta Dashboard.
          </p>
        )}
      </div>
    </div>
  );
}
