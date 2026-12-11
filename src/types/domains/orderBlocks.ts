import type { CandlePoint } from './equities.ts';

export type ObTimeframe = '5m' | '15m' | '1h' | '1d';

export type ObBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export type ObZoneStatus = 'UNMITIGATED' | 'TESTED' | 'MITIGATED';

export type ObLiquidityTrapType =
  | 'NONE'
  | 'BULL_TRAP_SWEEP'
  | 'BEAR_TRAP_SWEEP'
  | 'EQH_POOL'
  | 'EQL_POOL';

export type ObStructureBreakType =
  | 'BOS_BULL'
  | 'BOS_BEAR'
  | 'CHOCH_BULL'
  | 'CHOCH_BEAR'
  | 'NONE';

export type ObSetupStatus = 'WATCHING' | 'TRIGGERED' | 'COMPLETED' | 'INVALIDATED';

export type ObJournalSetupType =
  | 'BULLISH_OB'
  | 'BEARISH_OB'
  | 'LIQUIDITY_SWEEP'
  | 'FVG_BOS';

export interface ObZone {
  id: string;
  type: 'BULLISH' | 'BEARISH';
  status: ObZoneStatus;
  startIndex: number;
  endIndex: number;
  startTime: number;
  startLabel: string;
  high: number;
  low: number;
  midpoint: number;
  displacementPct: number;
  volumeMultiplier: number;
  strengthScore: number;
  mitigatedIndex: number | null;
  confirmedByBos: boolean;
  confirmedByFvg: boolean;
}

export interface ObFairValueGap {
  id: string;
  type: 'BULLISH' | 'BEARISH';
  startIndex: number;
  startTime: number;
  top: number;
  bottom: number;
  filled: boolean;
  filledIndex: number | null;
}

export interface ObLiquidityLevel {
  id: string;
  kind: 'EQH' | 'EQL' | 'PDH' | 'PDL' | 'ORH' | 'ORL' | 'SWEEP_HIGH' | 'SWEEP_LOW';
  label: string;
  price: number;
  startIndex: number;
  swept: boolean;
  sweptIndex: number | null;
  isTrap: boolean;
}

export interface ObStructureBreak {
  id: string;
  kind: 'BOS_BULL' | 'BOS_BEAR' | 'CHOCH_BULL' | 'CHOCH_BEAR';
  label: string;
  price: number;
  pivotIndex: number;
  breakIndex: number;
  breakLabel: string;
}

export interface ObTradePlan {
  direction: 'LONG' | 'SHORT';
  entryLow: number;
  entryHigh: number;
  entryMid: number;
  stopLoss: number;
  target1: number;
  target2: number;
  riskPct: number;
  reward1Pct: number;
  reward2Pct: number;
  riskReward1: number;
  riskReward2: number;
  basisLabel: string;
}

export interface ObScanCandidate {
  symbol: string;
  ticker: string;
  companyName: string;
  sector: string;
  isPortfolioHolding: boolean;
  isWatchlist: boolean;
  ltp: number;
  openPrice: number;
  prevClose: number;
  dayChangePct: number;
  moveFromOpenPct: number;
  volumeRatio: number;
  bias: ObBias;
  institutionalScore: number;
  cleanMoveRatio: number;
  activeOrderBlock: ObZone | null;
  activeObCount: number;
  distanceToZonePct: number | null;
  inZoneNow: boolean;
  liquidityTrap: ObLiquidityTrapType;
  liquidityTrapLabel: string;
  lastStructureBreak: ObStructureBreakType;
  activeFvgCount: number;
  tradePlan: ObTradePlan | null;
  lastBarLabel: string;
}

export interface ObSectorBreadth {
  sector: string;
  totalCount: number;
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  avgMovePct: number;
  topBullTicker: string | null;
  topBearTicker: string | null;
}

export interface ObScanResponse {
  timeframe: ObTimeframe;
  scannedCount: number;
  advancingCount: number;
  decliningCount: number;
  neutralCount: number;
  marketBias: ObBias;
  activeBullishObCount: number;
  activeBearishObCount: number;
  liquidityTrapsCount: number;
  sectorBreadth: ObSectorBreadth[];
  bullishBoard: ObScanCandidate[];
  bearishBoard: ObScanCandidate[];
  allCandidates: ObScanCandidate[];
  computedAt: string;
}

export interface ObChartResponse {
  symbol: string;
  ticker: string;
  companyName: string;
  sector: string;
  timeframe: ObTimeframe;
  ltp: number;
  dayChangePct: number;
  moveFromOpenPct: number;
  bias: ObBias;
  institutionalScore: number;
  cleanMoveRatio: number;
  atr14: number;
  candles: CandlePoint[];
  orderBlocks: ObZone[];
  fairValueGaps: ObFairValueGap[];
  liquidityLevels: ObLiquidityLevel[];
  structureBreaks: ObStructureBreak[];
  tradePlan: ObTradePlan | null;
  liquidityTrap: ObLiquidityTrapType;
  liquidityTrapLabel: string;
  lastStructureBreak: ObStructureBreakType;
  computedAt: string;
}

export interface SavedObSetupRecord {
  id: string;
  userId: string;
  symbol: string;
  ticker: string;
  companyName: string;
  sector: string;
  timeframe: ObTimeframe;
  bias: 'BULLISH' | 'BEARISH';
  zoneLow: number;
  zoneHigh: number;
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  riskReward: number;
  setupTag: string;
  notes: string;
  status: ObSetupStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ObJournalEntryRecord {
  id: string;
  userId: string;
  symbol: string;
  ticker: string;
  companyName: string;
  direction: 'LONG' | 'SHORT';
  timeframe: ObTimeframe;
  setupType: ObJournalSetupType;
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  exitPrice: number | null;
  quantity: number;
  status: 'OPEN' | 'CLOSED';
  realizedPnl: number;
  rMultiple: number;
  entryDate: string;
  exitDate: string;
  thesis: string;
  lesson: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
