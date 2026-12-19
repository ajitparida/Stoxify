import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Crosshair,
  Layers,
  RefreshCw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { MarketQuote } from '../../types/market';
import { formatINR, formatPercent } from '../../utils/portfolioAnalytics';

export interface DailyActionItem {
  id: string;
  tone: 'danger' | 'amber' | 'bull' | 'bear' | 'info';
  title: string;
  detail: string;
  metric?: string;
  ctaLabel: string;
  onAction: () => void;
}

export interface TopMoverItem {
  key: string;
  kind: 'Equity' | 'Mutual Fund';
  name: string;
  subtitle: string;
  value: number;
  gain: number;
  gainPct: number;
  onClick: () => void;
}

interface OverviewActionFeedSectionProps {
  dailyActionFeed: DailyActionItem[];
  loadingObScan: boolean;
  hasAnyPortfolio: boolean;
  topMovers: TopMoverItem[];
  sensexQuote: MarketQuote | null;
  onRefreshObScan: () => void;
  onNavigate: (
    tab: 'discovery' | 'orderBlocks',
    subTab?: string
  ) => void;
  onInspectChart: (symbol: string) => void;
  onAddMutualFund: () => void;
}

export function OverviewActionFeedSection({
  dailyActionFeed,
  loadingObScan,
  hasAnyPortfolio,
  topMovers,
  sensexQuote,
  onRefreshObScan,
  onNavigate,
  onInspectChart,
  onAddMutualFund,
}: OverviewActionFeedSectionProps) {
  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Daily Action Feed</h3>
            <p className="text-xs text-slate-500">
              Prioritized portfolio alerts and live setups that need your attention now
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshObScan}
            disabled={loadingObScan}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${loadingObScan ? 'animate-spin text-blue-700' : ''}`} />
            Refresh
          </button>
        </div>

        {loadingObScan && dailyActionFeed.length === 0 ? (
          <div className="divide-y divide-slate-100">
            {[0, 1, 2].map((i) => (
              <div key={i} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 bg-slate-100 rounded w-56" />
                  <div className="h-3 bg-slate-100 rounded w-80 max-w-full" />
                </div>
                <div className="h-7 w-24 bg-slate-100 rounded-lg shrink-0" />
              </div>
            ))}
          </div>
        ) : dailyActionFeed.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-2">
            <div className="text-sm font-semibold text-slate-900">All clear for right now</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              No urgent portfolio issues or active zone triggers right now. Browse Market Discovery or Smart Money Zones to scout new opportunities.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {dailyActionFeed.map((item) => {
              const Icon =
                item.tone === 'danger'
                  ? AlertTriangle
                  : item.tone === 'amber'
                    ? Sparkles
                    : item.tone === 'bull'
                      ? ArrowUpRight
                      : item.tone === 'bear'
                        ? ArrowDownRight
                        : Bookmark;
              const iconClass =
                item.tone === 'danger'
                  ? 'text-rose-700 bg-rose-50 border-rose-200'
                  : item.tone === 'amber'
                    ? 'text-amber-700 bg-amber-50 border-amber-200'
                    : item.tone === 'bull'
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : item.tone === 'bear'
                        ? 'text-rose-700 bg-rose-50 border-rose-200'
                        : 'text-blue-700 bg-blue-50 border-blue-200';

              return (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">{item.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5 font-mono-tabular">
                        {item.detail}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                    {item.metric && (
                      <span className="text-xs font-mono-tabular font-semibold text-slate-700 hidden md:inline">
                        {item.metric}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={item.onAction}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      {item.ctaLabel} <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Side: Quick Shortcuts or Top Movers */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        {hasAnyPortfolio && topMovers.length > 0 ? (
          <>
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Top Portfolio Movers</h3>
                <p className="text-xs text-slate-500">Largest impact across your holdings</p>
              </div>
            </div>
            <div className="divide-y divide-slate-100 flex-1">
              {topMovers.map((item) => {
                const pos = item.gain >= 0;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    className="w-full px-5 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.kind} · {item.subtitle}
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <div className="text-xs font-semibold text-slate-900">
                        {formatINR(item.value)}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          pos ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatPercent(item.gainPct)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Quick Market Shortcuts</h3>
              <p className="text-xs text-slate-500">Jump right into live Indian market tools</p>
            </div>
            <div className="divide-y divide-slate-100 flex-1">
              <button
                type="button"
                onClick={() => onNavigate('orderBlocks')}
                className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Crosshair className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">Smart Money Zones</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Simple Buy/Sell setup cards with entry, stop &amp; goal
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('discovery', 'signals')}
                className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <TrendingUp className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      Research Signals &amp; Screener
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Swing setups, 4-pillar confidence scores &amp; AI baskets
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onInspectChart('^NSEI')}
                className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      Live Charts + AI Outlook
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {sensexQuote
                        ? `SENSEX ${sensexQuote.price.toLocaleString('en-IN')} (${formatPercent(sensexQuote.changePercent)})`
                        : 'Inspect any NSE/BSE stock with AI target & stop'}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={onAddMutualFund}
                className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Layers className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900">
                      Mutual Fund Direct-Switch Audit
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Spot Regular commission leaks and compare Direct peers
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
