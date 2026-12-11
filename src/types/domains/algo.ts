import type { AlgoTimeframe } from './equities.ts';

export type AlgoIndicator =
  | 'RSI_14'
  | 'PRICE_VS_SMA50'
  | 'PRICE_VS_SMA200'
  | 'EMA20_VS_SMA50'
  | 'VOLUME_RATIO'
  | 'DAY_CHANGE_PCT'
  | 'SMA50_SLOPE_PCT';

export type AlgoComparator = 'LT' | 'LTE' | 'GT' | 'GTE' | 'CROSS_ABOVE' | 'CROSS_BELOW';

export type AlgoLogicOperator = 'AND' | 'OR';

export type AlgoStrategyStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'PAUSED_RISK_CAP';

export interface AlgoRuleCondition {
  id: string;
  indicator: AlgoIndicator;
  comparator: AlgoComparator;
  threshold: number;
  label: string;
}

export interface AlgoStrategyDraft {
  name: string;
  prompt: string;
  summary: string;
  symbols: string[];
  timeframe: AlgoTimeframe;
  logicOperator: AlgoLogicOperator;
  entryConditions: AlgoRuleCondition[];
  exitConditions: AlgoRuleCondition[];
  virtualCapital: number;
  allocationPercent: number;
  stopLossPct: number;
  takeProfitPct: number;
  trailingStopPct: number;
  maxOpenPositions: number;
  dailyLossCapPct: number;
  slippageBps: number;
}

export interface AlgoStrategyRecord extends AlgoStrategyDraft {
  id: string;
  userId: string;
  status: AlgoStrategyStatus;
  lastBacktestReturnPct?: number;
  lastBacktestSharpe?: number;
  lastBacktestMaxDrawdownPct?: number;
  lastBacktestWinRatePct?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AlgoCompileResponse {
  strategy: AlgoStrategyDraft;
  analysisSource: 'gemini' | 'fallback_engine';
  quotaNotice?: string;
  generatedAt: string;
}

export interface AlgoEquityCurvePoint {
  dateLabel: string;
  equity: number;
  benchmarkEquity: number;
  equityIndexed: number;
  niftyIndexed: number;
  drawdownPct: number;
}

export type AlgoExitReason =
  | 'TARGET'
  | 'STOP_LOSS'
  | 'TRAILING_STOP'
  | 'EXIT_SIGNAL'
  | 'DAILY_LOSS_CAP'
  | 'END_OF_WINDOW';

export interface AlgoBacktestTrade {
  id: string;
  symbol: string;
  ticker: string;
  entryDate: string;
  exitDate: string;
  barsHeld: number;
  quantity: number;
  entryPrice: number;
  exitPrice: number;
  grossPnl: number;
  netPnl: number;
  pnlPct: number;
  exitReason: AlgoExitReason;
}

export interface AlgoBacktestSummary {
  initialCapital: number;
  finalEquity: number;
  netPnl: number;
  totalReturnPct: number;
  niftyReturnPct: number;
  alphaPct: number;
  cagrPct: number;
  sharpeRatio: number;
  maxDrawdownPct: number;
  winRatePct: number;
  profitFactor: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  guardrailHaltsTriggered: number;
  avgHoldingBars: number;
}

export interface AlgoBacktestResult {
  strategyName: string;
  timeframe: AlgoTimeframe;
  symbolsTested: string[];
  barCount: number;
  summary: AlgoBacktestSummary;
  equityCurve: AlgoEquityCurvePoint[];
  trades: AlgoBacktestTrade[];
  guardrailEvents: Array<{ dateLabel: string; message: string }>;
  ranAt: string;
}

export type AlgoOrderSide = 'BUY' | 'SELL';

export type AlgoOrderStatus = 'FILLED' | 'BLOCKED_RISK_CAP' | 'BLOCKED_FUNDS' | 'CANCELLED';

export interface AlgoOrderRecord {
  id: string;
  userId: string;
  strategyId: string;
  strategyName: string;
  symbol: string;
  side: AlgoOrderSide;
  status: AlgoOrderStatus;
  quantity: number;
  price: number;
  notionalValue: number;
  realizedPnl: number;
  triggerReason: string;
  executedAtIso: string;
  tradingDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AlgoOrderDraft = Omit<AlgoOrderRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;

export interface PaperPositionSnapshot {
  strategyId: string;
  strategyName: string;
  symbol: string;
  ticker: string;
  quantity: number;
  avgEntryPrice: number;
  livePrice: number;
  investedValue: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  stopLossPrice: number;
  targetPrice: number;
  enteredAtIso: string;
}

export interface AlgoPaperStrategyTelemetry {
  strategyId: string;
  strategyName: string;
  status: AlgoStrategyStatus;
  virtualCapital: number;
  availableCash: number;
  investedCapital: number;
  realizedPnlTotal: number;
  todayRealizedPnl: number;
  todayUnrealizedPnl: number;
  todayTotalPnl: number;
  todayLossPct: number;
  dailyLossCapPct: number;
  dailyCapBreached: boolean;
  openPositionsCount: number;
  maxOpenPositions: number;
}

export interface AlgoPaperEvaluateResponse {
  newOrders: AlgoOrderDraft[];
  strategyStatusUpdates: Array<{ strategyId: string; status: AlgoStrategyStatus; reason: string }>;
  openPositions: PaperPositionSnapshot[];
  strategyTelemetry: AlgoPaperStrategyTelemetry[];
  evaluatedAt: string;
}
