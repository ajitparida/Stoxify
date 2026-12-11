import type { HorizonProjection } from './equities.ts';

export type MfPlanType = 'Direct' | 'Regular';
export type MfOptionType = 'Growth' | 'IDCW';
export type MfHoldingSource = 'manual' | 'screenshot' | 'cas_pdf';
export type MfReportGrade = 'A+' | 'A' | 'B' | 'C' | 'D';
export type MfSwitchAction = 'HOLD' | 'SWITCH_TO_DIRECT' | 'SWITCH_PEER';
export type MfTimingVerdict =
  | 'SWITCH_NOW'
  | 'WAIT_EXIT_LOAD'
  | 'STAGGER_FOR_LTCG'
  | 'HOLD_STEADY';

export interface MutualFundHoldingRecord {
  id: string;
  userId: string;
  schemeCode: string;
  schemeName: string;
  fundHouse: string;
  category: string;
  planType: MfPlanType;
  optionType: MfOptionType;
  units: number;
  avgNav: number;
  purchaseDate: string;
  isSip: boolean;
  monthlySipAmount?: number;
  folioNumber?: string;
  source: MfHoldingSource;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MfSearchResult {
  schemeCode: string;
  schemeName: string;
  planType: MfPlanType;
  optionType: MfOptionType;
}

export interface MfNavPoint {
  date: string;
  nav: number;
  indexedFund?: number;
  indexedBenchmark?: number;
}

export interface MfFifoBreakdown {
  lotCount: number;
  isSipReconstructed: boolean;
  exitLoadFreeUnits: number;
  exitLoadFreeValue: number;
  ltcgEligibleUnits: number;
  ltcgEligibleValue: number;
  stcgUnits: number;
  stcgValue: number;
  exitLoadTaxedUnits: number;
  exitLoadTaxedValue: number;
  oldestLotDate: string;
  newestLotDate: string;
}

export interface MfSwitchSuggestion {
  action: MfSwitchAction;
  timingVerdict: MfTimingVerdict;
  targetSchemeCode: string | null;
  targetSchemeName: string | null;
  targetCategory: string | null;
  targetExpenseRatio: number | null;
  targetReturn1Y: number | null;
  targetReturn3Y: number | null;
  targetGrade: MfReportGrade | null;
  annualCommissionSaved: number;
  tenYearProjectedExtraWealth: number;
  holdingDays: number;
  exitLoadWindowDays: number;
  exitLoadRatePct: number;
  exitLoadRuleLabel?: string;
  daysUntilExitLoadFree: number;
  estimatedExitLoad: number;
  taxCategory: 'EQUITY' | 'DEBT';
  taxType: 'STCG' | 'LTCG' | 'SLAB' | 'NO_GAIN';
  estimatedTax: number;
  netFirstYearBenefit: number;
  breakEvenMonths: number | null;
  fifoBreakdown?: MfFifoBreakdown;
  rationale: string;
}

export interface AnalyzedMutualFund {
  holding: MutualFundHoldingRecord;
  latestNav: number;
  previousNav: number;
  navDate: string;
  hasLiveNav?: boolean;
  dayChangePercent: number;
  investedValue: number;
  currentValue: number;
  unrealizedGain: number;
  unrealizedGainPercent: number;
  estExpenseRatio: number;
  terSource?: 'AMC Verified' | 'Category Est.';
  annualFeeDrag: number;
  benchmarkName: string;
  return1Y: number | null;
  return3Y: number | null;
  return5Y: number | null;
  benchmarkReturn1Y: number | null;
  benchmarkReturn3Y: number | null;
  benchmarkReturn5Y?: number | null;
  alpha3Y: number | null;
  beta: number | null;
  sharpeRatio: number | null;
  maxDrawdown: number | null;
  downsideCapture: number | null;
  rollingBeatRate: number | null;
  consistencyScore: number;
  downsideProtectionScore: number;
  reportCardGrade: MfReportGrade;
  navHistory: MfNavPoint[];
  switchSuggestion: MfSwitchSuggestion;
}

export interface MutualFundSummaryMetrics {
  totalInvested: number;
  totalCurrent: number;
  totalGain: number;
  totalGainPercent: number;
  estXirr: number | null;
  totalAnnualFeeDrag: number;
  regularCommissionLeak: number;
  tenYearCommissionLeak: number;
  switchCount: number;
  regularPlanCount: number;
  underperformerCount: number;
}

export interface MutualFundAnalysisResponse {
  funds: AnalyzedMutualFund[];
  summary: MutualFundSummaryMetrics;
  analyzedAt: string;
}

export interface ParsedMutualFundImportRow {
  tempId: string;
  rawSchemeName: string;
  resolvedSchemeCode: string;
  resolvedSchemeName: string;
  fundHouse: string;
  category: string;
  planType: MfPlanType;
  optionType: MfOptionType;
  units: number;
  avgNav: number;
  purchaseDate: string;
  isSip: boolean;
  monthlySipAmount: number;
  folioNumber: string;
  latestNav: number | null;
  verified: boolean;
  confidence: 'high' | 'medium' | 'low';
  notes: string;
  screenshotInvestedAmount?: number;
  screenshotCurrentValue?: number;
}

export interface MutualFundImportParseResponse {
  sourceDetected: string;
  holdings: ParsedMutualFundImportRow[];
  warnings: string[];
}

export interface MfAiSwitchAdviceResponse {
  portfolioVerdict: string;
  priorityMove: string;
  taxOptimizationNote: string;
  portfolioProjection?: HorizonProjection;
  recommendations: Array<{
    schemeCode: string;
    actionSummary: string;
    executionSteps: string;
    projection?: HorizonProjection;
  }>;
  guardrailWarnings?: string[];
  analysisSource?: 'gemini' | 'fallback_engine';
  quotaNotice?: string;
  generatedAt: string;
}

export type MfBasketSleeveKey =
  | 'nifty50'
  | 'niftyNext50'
  | 'midcap150'
  | 'smallcap250'
  | 'gold'
  | 'debt'
  | 'custom';

export type MfMarketRegime = 'BULL' | 'SIDEWAYS' | 'DEFENSIVE';

export type MfBasketTemplateId = 'long_term' | 'mid_term' | 'short_term' | 'custom';

export type MfBasketRebalanceMode = 'DYNAMIC_MONTHLY' | 'STATIC';

export interface MfBasketSleeveConfig {
  sleeveKey: MfBasketSleeveKey;
  label: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  schemeCode: string;
  schemeName: string;
  fundHouse: string;
  category: string;
  weightPct: number;
  color: string;
  latestNav: number;
  latestNavDate: string | null;
  return1Y: number | null;
  return3Y: number | null;
  estTer: number;
}

export interface MfBasketHorizonMetric {
  horizonKey: '1Y' | '2Y' | '3Y' | '4Y' | 'SINCE_LIVE';
  label: string;
  subLabel?: string;
  sipReturnPct: number | null;
  sipBenchmarkPct: number | null;
  sipAlphaPct: number | null;
  lumpsumReturnPct: number | null;
  lumpsumBenchmarkPct: number | null;
  lumpsumAlphaPct: number | null;
}

export interface MfBasketGrowthPoint {
  date: string;
  basketIndex: number;
  benchmarkIndex: number;
  regime: MfMarketRegime;
  equityPct: number;
  goldPct: number;
  debtPct: number;
}

export interface MfMarketRegimeSnapshot {
  regime: MfMarketRegime;
  label: string;
  description: string;
  benchmarkSymbol: string;
  benchmarkName: string;
  benchmarkPrice: number;
  dma50: number;
  dma200: number;
  distFrom200DmaPct: number;
  rsi14: number;
  drawdown6mPct: number;
  asOfDate: string;
}

export interface ComputedMfSipBasket {
  id: string;
  templateId: MfBasketTemplateId;
  name: string;
  horizonLabel: string;
  tagline: string;
  benchmarkLabel: string;
  highlights: string[];
  rebalanceMode: MfBasketRebalanceMode;
  sinceLiveDate: string;
  sinceLiveSipXirr: number | null;
  sinceLiveBenchmarkSipXirr: number | null;
  sinceLiveSipAlpha: number | null;
  sinceLiveLumpsumCagr: number | null;
  sinceLiveBenchmarkLumpsumCagr: number | null;
  sinceLiveLumpsumAlpha: number | null;
  maxDrawdownPct: number | null;
  benchmarkMaxDrawdownPct: number | null;
  weightedTerPct: number;
  sleeves: MfBasketSleeveConfig[];
  regimeMatrix: Record<MfMarketRegime, { equityPct: number; goldPct: number; debtPct: number }>;
  performance: MfBasketHorizonMetric[];
  growthSeries: MfBasketGrowthPoint[];
}

export interface MfSipBasketsResponse {
  marketRegime: MfMarketRegimeSnapshot;
  defaultSleeves: MfBasketSleeveConfig[];
  baskets: ComputedMfSipBasket[];
  computedAt: string;
}

export interface MfBasketSimulateSleeveInput {
  sleeveKey: MfBasketSleeveKey;
  label: string;
  assetClass?: 'Equity' | 'Gold' | 'Debt';
  schemeCode: string;
  schemeName?: string;
  weightPct: number;
  color?: string;
}

export interface MfBasketSimulateRequest {
  name?: string;
  templateId?: MfBasketTemplateId;
  rebalanceMode: MfBasketRebalanceMode;
  sleeves: MfBasketSimulateSleeveInput[];
}

export interface SavedSipBasketSleeve {
  sleeveKey: MfBasketSleeveKey;
  label: string;
  assetClass: 'Equity' | 'Gold' | 'Debt';
  schemeCode: string;
  schemeName: string;
  targetWeightPct: number;
  color: string;
}

export interface SavedSipBasketRecord {
  id: string;
  userId: string;
  name: string;
  templateId: MfBasketTemplateId;
  investmentMode: 'SIP' | 'LUMPSUM';
  monthlyAmount: number;
  sipDay: number;
  rebalanceMode: MfBasketRebalanceMode;
  status: 'ACTIVE' | 'PAUSED';
  sleeves: SavedSipBasketSleeve[];
  lastRebalancedRegime: MfMarketRegime;
  lastRebalancedDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
