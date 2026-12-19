import type { ReactNode } from 'react';
import { ArrowRight, Check, RefreshCw, Sliders } from 'lucide-react';
import type {
  ComputedMfSipBasket,
  MfBasketTemplateId,
  MfMarketRegimeSnapshot,
} from '../../types/market';
import { regimeToneClass } from './sipBasketHelpers';

interface SipHorizonCardsGridProps {
  marketRegime: MfMarketRegimeSnapshot;
  baskets: ComputedMfSipBasket[];
  activeTemplateId: MfBasketTemplateId | null;
  perfMode: 'SIP' | 'LUMPSUM';
  builderOpen: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onToggleBuilder: () => void;
  onSelectHorizonBasket: (templateId: MfBasketTemplateId) => void;
  children?: ReactNode;
}

export function SipHorizonCardsGrid({
  marketRegime,
  baskets,
  activeTemplateId,
  perfMode,
  builderOpen,
  refreshing,
  onRefresh,
  onToggleBuilder,
  onSelectHorizonBasket,
  children,
}: SipHorizonCardsGridProps) {
  return (
    <>
      {/* Live Market Regime Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-slate-900">Monthly Regime Engine</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${regimeToneClass(marketRegime.regime)}`}>
              {marketRegime.label}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {marketRegime.benchmarkName} {marketRegime.benchmarkPrice.toLocaleString('en-IN')}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              200-DMA {marketRegime.distFrom200DmaPct >= 0 ? '+' : ''}
              {marketRegime.distFrom200DmaPct.toFixed(1)}%
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">RSI {marketRegime.rsi14}</span>
          </div>
          <p className="text-xs text-slate-600">{marketRegime.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Live NAVs
          </button>
          <button
            type="button"
            onClick={onToggleBuilder}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              builderOpen
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-blue-700 text-white hover:bg-blue-800'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            {builderOpen ? 'Close Custom Builder' : 'Build Custom Basket'}
          </button>
        </div>
      </div>

      {children}

      {/* Horizon Basket Cards (Long Term / Mid Term / Short Term) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {baskets.map((basket) => {
          const isSelected = !builderOpen && activeTemplateId === basket.templateId;
          const headlineReturn =
            perfMode === 'SIP' ? basket.sinceLiveSipXirr : basket.sinceLiveLumpsumCagr;
          const headlineBench =
            perfMode === 'SIP'
              ? basket.sinceLiveBenchmarkSipXirr
              : basket.sinceLiveBenchmarkLumpsumCagr;
          const headlineAlpha =
            perfMode === 'SIP' ? basket.sinceLiveSipAlpha : basket.sinceLiveLumpsumAlpha;
          const positiveAlpha = (headlineAlpha ?? 0) >= 0;
          const activeSleeves = basket.sleeves.filter((s) => s.weightPct > 0);

          return (
            <button
              key={basket.id}
              type="button"
              onClick={() => onSelectHorizonBasket(basket.templateId)}
              className={`text-left bg-white rounded-xl p-5 transition-colors flex flex-col justify-between gap-4 border ${
                isSelected
                  ? 'border-blue-700 ring-1 ring-blue-700'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-slate-500">{basket.tagline}</div>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <h3 className="text-base font-bold text-slate-900">{basket.name}</h3>
                    <span className="text-xs text-slate-500 whitespace-nowrap">
                      {basket.horizonLabel}
                    </span>
                  </div>
                </div>

                {/* XIRR vs Benchmark */}
                <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100">
                  <div>
                    <div className="text-[11px] text-slate-500">
                      Since Live {perfMode === 'SIP' ? 'XIRR' : 'CAGR'}
                    </div>
                    <div className="text-xl font-bold font-mono-tabular text-green-700 mt-0.5">
                      {headlineReturn !== null ? `${headlineReturn.toFixed(2)}%` : '—'}
                    </div>
                    {headlineAlpha !== null && (
                      <div
                        className={`text-[11px] font-mono-tabular font-semibold mt-0.5 ${
                          positiveAlpha ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {positiveAlpha ? '+' : ''}
                        {headlineAlpha.toFixed(2)}% Alpha
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">{basket.benchmarkLabel}</div>
                    <div className="text-xl font-bold font-mono-tabular text-slate-900 mt-0.5">
                      {headlineBench !== null ? `${headlineBench.toFixed(2)}%` : '—'}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                      Est. TER {basket.weightedTerPct.toFixed(2)}%
                    </div>
                  </div>
                </div>

                {/* Guardrail Highlights */}
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {basket.highlights.map((pt, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-green-700 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Current Month Stacked Allocation Preview */}
              <div className="space-y-2 pt-2">
                <div className="flex h-2.5 w-full overflow-hidden rounded-md bg-slate-100">
                  {activeSleeves.map((s) => (
                    <div
                      key={s.sleeveKey}
                      style={{ width: `${s.weightPct}%`, backgroundColor: s.color }}
                      title={`${s.label}: ${s.weightPct}%`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-mono-tabular">
                    {activeSleeves.length} Direct AMFI funds · Monthly rebalance
                  </span>
                  <span className="font-semibold text-blue-700 inline-flex items-center gap-1 whitespace-nowrap">
                    {isSelected ? 'Selected' : 'Inspect'} <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}
