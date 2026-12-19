import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Database,
  FileSpreadsheet,
  Layers,
  Loader2,
  MoreHorizontal,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AnalyzedMutualFund,
  MfAiSwitchAdviceResponse,
  MfBasketRebalanceMode,
  MfBasketTemplateId,
  MfMarketRegime,
  MutualFundAnalysisResponse,
  MutualFundHoldingRecord,
  SavedSipBasketRecord,
  SavedSipBasketSleeve,
} from '../types/market';
import { formatINR, formatPercent } from '../utils/portfolioAnalytics';
import { MfSipBasketsView } from './MfSipBasketsView';
import { exportMutualFundsCsv } from './mutualFunds/mfHelpers';
import { MfLedgerTab } from './mutualFunds/MfLedgerTab';
import { MfReportCardTab } from './mutualFunds/MfReportCardTab';
import { MfSwitchesTab } from './mutualFunds/MfSwitchesTab';

interface MutualFundsViewProps {
  holdings: MutualFundHoldingRecord[];
  analysis: MutualFundAnalysisResponse | null;
  loadingAnalysis: boolean;
  analysisError: string | null;
  isGuestMode: boolean;
  taxSlabPct: number;
  ltcgExemptionRemaining: number;
  busyAction?: boolean;
  onChangeTaxProfile: (taxSlabPct: number, ltcgExemptionRemaining: number) => void;
  onAddFund: () => void;
  onImportCasOrScreenshot: () => void;
  onEditFund: (holding: MutualFundHoldingRecord) => void;
  onDeleteFund: (id: string) => void;
  onPreloadDemo: () => void;
  onClearAll: () => void;
  aiAdvice: MfAiSwitchAdviceResponse | null;
  aiAdviceLoading: boolean;
  aiAdviceError: string | null;
  onGenerateAiAdvice: () => void;
  onRefreshAnalysis: () => void;
  savedSipBaskets: SavedSipBasketRecord[];
  onSaveSipBasket: (input: {
    id?: string;
    name: string;
    templateId: MfBasketTemplateId;
    investmentMode: 'SIP' | 'LUMPSUM';
    monthlyAmount: number;
    sipDay: number;
    rebalanceMode: MfBasketRebalanceMode;
    status?: 'ACTIVE' | 'PAUSED';
    sleeves: SavedSipBasketSleeve[];
    lastRebalancedRegime: MfMarketRegime;
    lastRebalancedDate: string;
  }) => Promise<void>;
  onUpdateSipBasket: (
    basketId: string,
    patch: {
      status?: 'ACTIVE' | 'PAUSED';
      sleeves?: SavedSipBasketSleeve[];
      lastRebalancedRegime?: MfMarketRegime;
      lastRebalancedDate?: string;
      monthlyAmount?: number;
      sipDay?: number;
    }
  ) => Promise<void>;
  onDeleteSipBasket: (basketId: string) => Promise<void>;
  onAddBasketToMutualFunds: (
    items: Array<{
      schemeCode: string;
      schemeName: string;
      fundHouse: string;
      category: string;
      units: number;
      avgNav: number;
      purchaseDate: string;
      isSip: boolean;
      monthlySipAmount: number;
    }>
  ) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type MfSubTab = 'ledger' | 'report_card' | 'switches' | 'sip_baskets';

export function MutualFundsView({
  holdings,
  analysis,
  loadingAnalysis,
  analysisError,
  isGuestMode,
  taxSlabPct,
  ltcgExemptionRemaining,
  busyAction = false,
  onChangeTaxProfile,
  onAddFund,
  onImportCasOrScreenshot,
  onEditFund,
  onDeleteFund,
  onPreloadDemo,
  onClearAll,
  aiAdvice,
  aiAdviceLoading,
  aiAdviceError,
  onGenerateAiAdvice,
  onRefreshAnalysis,
  savedSipBaskets,
  onSaveSipBasket,
  onUpdateSipBasket,
  onDeleteSipBasket,
  onAddBasketToMutualFunds,
  onNotify,
}: MutualFundsViewProps) {
  const [subTab, setSubTab] = useState<MfSubTab>('ledger');
  const [selectedSchemeCode, setSelectedSchemeCode] = useState<string>('');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  const funds = analysis?.funds ?? [];
  const summary = analysis?.summary ?? {
    totalInvested: 0,
    totalCurrent: 0,
    totalGain: 0,
    totalGainPercent: 0,
    estXirr: null,
    totalAnnualFeeDrag: 0,
    regularCommissionLeak: 0,
    tenYearCommissionLeak: 0,
    switchCount: 0,
    regularPlanCount: 0,
    underperformerCount: 0,
  };

  const missingNavFunds = useMemo(() => funds.filter((f) => f.hasLiveNav === false), [funds]);

  const activeFund: AnalyzedMutualFund | null = useMemo(() => {
    if (funds.length === 0) return null;
    return funds.find((f) => f.holding.schemeCode === selectedSchemeCode) ?? funds[0];
  }, [funds, selectedSchemeCode]);

  const actionableSwitches = useMemo(
    () => funds.filter((f) => f.switchSuggestion.action !== 'HOLD'),
    [funds]
  );

  const gainPositive = summary.totalGain >= 0;

  return (
    <div className="space-y-6">
      {/* Guest Mode Banner (only when holdings exist) */}
      {isGuestMode && holdings.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Guest Session Active</span>
            <span className="mx-2 text-slate-300">·</span>
            Scored against live AMFI NAV histories. Sign in with Google to persist your schemes
            permanently.
          </div>
          <button
            type="button"
            onClick={onImportCasOrScreenshot}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" /> Import CAS / Screenshots
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Mutual Fund Portfolio Value</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {formatINR(summary.totalCurrent)}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            Invested {formatINR(summary.totalInvested)} · {holdings.length}{' '}
            {holdings.length === 1 ? 'scheme' : 'schemes'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Net Gain &amp; Est. XIRR</div>
          <div
            className={`text-2xl font-bold font-mono-tabular mt-1.5 ${
              gainPositive ? 'text-green-700' : 'text-red-700'
            }`}
          >
            {gainPositive ? '+' : ''}
            {formatINR(summary.totalGain)}
          </div>
          <div className="flex items-center gap-2 text-xs font-mono-tabular mt-1">
            <span
              className={`inline-flex items-center gap-0.5 font-semibold ${
                gainPositive ? 'text-green-700' : 'text-red-700'
              }`}
            >
              {gainPositive ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownRight className="w-3.5 h-3.5" />
              )}
              {formatPercent(summary.totalGainPercent)}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              XIRR {summary.estXirr !== null ? formatPercent(summary.estXirr) : '—'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Annual Commission Leak (Regular)</div>
          <div
            className={`text-2xl font-bold font-mono-tabular mt-1.5 ${
              summary.regularCommissionLeak > 0 ? 'text-red-700' : 'text-green-700'
            }`}
          >
            {formatINR(summary.regularCommissionLeak)}
            <span className="text-xs font-normal text-slate-500">/yr</span>
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono-tabular">
            {summary.regularPlanCount} Regular {summary.regularPlanCount === 1 ? 'plan' : 'plans'} ·
            10Y drag {formatINR(summary.tenYearCommissionLeak)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Switch Opportunities</div>
          <div className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1.5">
            {summary.switchCount}{' '}
            <span className="text-sm font-medium text-slate-500">
              {summary.switchCount === 1 ? 'fund flagged' : 'funds flagged'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs mt-1">
            <span className="text-slate-500 font-mono-tabular">
              {summary.underperformerCount} lagging peer · {summary.regularPlanCount} Regular
            </span>
            {summary.switchCount > 0 && (
              <button
                type="button"
                onClick={() => setSubTab('switches')}
                className="text-blue-700 font-medium hover:underline whitespace-nowrap"
              >
                Review Switches →
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Workspace Navigation + Primary Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-3.5">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'ledger'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Holdings ({holdings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('report_card')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'report_card'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Fund Deep-Dive &amp; FIFO
          </button>
          <button
            type="button"
            onClick={() => setSubTab('switches')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'switches'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            AI Switch Plan ({actionableSwitches.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sip_baskets')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'sip_baskets'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Dynamic SIP Baskets{savedSipBaskets.length > 0 ? ` (${savedSipBaskets.length})` : ''}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onImportCasOrScreenshot}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" /> Import CSV / CAS
          </button>
          <button
            type="button"
            onClick={onAddFund}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Add Fund
          </button>

          {holdings.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-label="More mutual fund actions"
                className="inline-flex items-center justify-center p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
              {moreMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setMoreMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30 text-xs">
                    <button
                      type="button"
                      disabled={funds.length === 0 || aiAdviceLoading}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setSubTab('switches');
                        onGenerateAiAdvice();
                      }}
                      className="w-full px-3.5 py-2 text-left text-blue-800 hover:bg-blue-50 font-medium flex items-center gap-2 disabled:opacity-40"
                    >
                      {aiAdviceLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      AI Switch Strategy
                    </button>
                    <button
                      type="button"
                      disabled={funds.length === 0}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        exportMutualFundsCsv(funds);
                      }}
                      className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 disabled:opacity-40"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onClearAll();
                      }}
                      className="w-full px-3.5 py-2 text-left text-red-700 hover:bg-red-50 flex items-center gap-2 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear All Funds
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {analysisError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          <span>{analysisError}</span>
          <button
            type="button"
            onClick={onRefreshAnalysis}
            className="px-3 py-1 bg-white border border-red-200 rounded-md font-medium hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            Retry AMFI Sync
          </button>
        </div>
      )}

      {!loadingAnalysis && missingNavFunds.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <span className="font-semibold">
                {missingNavFunds.length} {missingNavFunds.length === 1 ? 'scheme' : 'schemes'} using
                imported Avg NAV fallback:
              </span>{' '}
              Live AMFI NAV could not be fetched for scheme code(s){' '}
              <span className="font-mono-tabular">
                {missingNavFunds.map((f) => f.holding.schemeCode).join(', ')}
              </span>
              . Retry AMFI sync or edit the scheme code.
            </span>
          </div>
          <button
            type="button"
            onClick={onRefreshAnalysis}
            className="px-3 py-1.5 bg-white border border-amber-300 rounded-lg font-medium hover:bg-amber-100 whitespace-nowrap shrink-0"
          >
            Refresh Live AMFI NAVs
          </button>
        </div>
      )}

      {/* Dynamic SIP Baskets Tab (Accessible even when holdings are empty) */}
      {subTab === 'sip_baskets' ? (
        <MfSipBasketsView
          savedBaskets={savedSipBaskets}
          analyzedFunds={funds}
          isGuestMode={isGuestMode}
          onSaveBasket={onSaveSipBasket}
          onUpdateBasket={onUpdateSipBasket}
          onDeleteBasket={onDeleteSipBasket}
          onAddBasketToMutualFunds={onAddBasketToMutualFunds}
          onNotify={onNotify}
        />
      ) : holdings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            No Mutual Fund holdings added yet
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Upload a Zerodha Coin/Kite CSV, CAMS/KFintech CAS PDF, or app screenshots, add any AMFI
            scheme manually, explore Dynamic SIP Baskets, or pre-load 5 sample schemes to test
            Report Card &amp; Direct Switch analysis.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSubTab('sip_baskets')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" /> Explore Dynamic SIP Baskets
            </button>
            <button
              type="button"
              onClick={onPreloadDemo}
              disabled={busyAction}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Database className="w-3.5 h-3.5" /> Pre-load Demo Funds
            </button>
            <button
              type="button"
              onClick={onImportCasOrScreenshot}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" /> Import CSV / CAS / Shots
            </button>
            <button
              type="button"
              onClick={onAddFund}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Add First Mutual Fund
            </button>
          </div>
        </div>
      ) : (
        <>
          {subTab === 'ledger' && (
            <MfLedgerTab
              funds={funds}
              holdingsCount={holdings.length}
              loadingAnalysis={loadingAnalysis}
              onSelectFundForReportCard={(schemeCode) => {
                setSelectedSchemeCode(schemeCode);
                setSubTab('report_card');
              }}
              onOpenSwitchesTab={() => setSubTab('switches')}
              onEditFund={onEditFund}
              onDeleteFund={onDeleteFund}
            />
          )}

          {subTab === 'report_card' && activeFund && (
            <MfReportCardTab
              funds={funds}
              activeFund={activeFund}
              onSelectSchemeCode={setSelectedSchemeCode}
            />
          )}

          {subTab === 'switches' && (
            <MfSwitchesTab
              actionableSwitches={actionableSwitches}
              taxSlabPct={taxSlabPct}
              ltcgExemptionRemaining={ltcgExemptionRemaining}
              onChangeTaxProfile={onChangeTaxProfile}
              aiAdvice={aiAdvice}
              aiAdviceLoading={aiAdviceLoading}
              aiAdviceError={aiAdviceError}
            />
          )}
        </>
      )}
    </div>
  );
}
