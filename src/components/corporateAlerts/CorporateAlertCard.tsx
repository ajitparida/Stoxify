import {
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  LineChart,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import type { CorporateAlertItem, SavedCorporateAlertRecord } from '../../types/market';
import {
  CATEGORY_META,
  formatCroreValue,
  formatRelativeDate,
  formatSignedDelta,
} from './corporateAlertsHelpers';

interface CorporateAlertCardProps {
  alert: CorporateAlertItem;
  isBeginner: boolean;
  isSaved: boolean;
  savedMeta?: SavedCorporateAlertRecord;
  whatsappConfigured: boolean;
  sending: boolean;
  summarizing: boolean;
  onDispatchWhatsApp: (alert: CorporateAlertItem) => Promise<void>;
  onSummarizeAlert: (alert: CorporateAlertItem) => Promise<void>;
  onToggleSave: (alert: CorporateAlertItem, currentlySaved: boolean) => Promise<void>;
  onOpenChart: (symbol: string) => void;
}

export function CorporateAlertCard({
  alert,
  isBeginner,
  isSaved,
  savedMeta,
  whatsappConfigured,
  sending,
  summarizing,
  onDispatchWhatsApp,
  onSummarizeAlert,
  onToggleSave,
  onOpenChart,
}: CorporateAlertCardProps) {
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
    <article className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
      {/* Clean Unboxed Metadata Header Line (Zero Static Pills) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 min-w-0">
          <span className="text-sm font-bold font-mono-tabular text-slate-900">{alert.ticker}</span>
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
          <span className="font-mono-tabular">{formatRelativeDate(alert.publishedAt)}</span>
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
      <h3 className="text-[15px] font-semibold text-slate-900 leading-snug">{alert.headline}</h3>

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
                  alert.earningsMetrics.revenueYoYPct >= 0 ? 'text-emerald-700' : 'text-red-700'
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
                  alert.earningsMetrics.patYoYPct >= 0 ? 'text-emerald-700' : 'text-red-700'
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
            onClick={() => void onDispatchWhatsApp(alert)}
            disabled={sending}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {whatsappConfigured ? 'Send to WhatsApp' : 'WhatsApp Preview'}
          </button>

          {!alert.aiSummarized && (
            <button
              type="button"
              onClick={() => void onSummarizeAlert(alert)}
              disabled={summarizing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {summarizing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              AI Brief
            </button>
          )}

          <button
            type="button"
            onClick={() => void onToggleSave(alert, isSaved)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              isSaved
                ? 'bg-slate-100 text-slate-900 border-slate-300'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {isSaved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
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
}
