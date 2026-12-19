import type { ObChartResponse, ObJournalSetupType, ObTimeframe } from '../../types/market';

export type TerminalSubTab = 'scanner' | 'chart' | 'setups' | 'journal';
export type BoardQuickFilter = 'all' | 'in_zone' | 'near_zone' | 'trap' | 'bos';
export type BoardSortKey = 'score' | 'move' | 'distance';

export interface JournalFormState {
  id?: string;
  symbol: string;
  ticker: string;
  companyName: string;
  direction: 'LONG' | 'SHORT';
  timeframe: ObTimeframe;
  setupType: ObJournalSetupType;
  entryPrice: string;
  stopLoss: string;
  targetPrice: string;
  exitPrice: string;
  quantity: string;
  status: 'OPEN' | 'CLOSED';
  entryDate: string;
  exitDate: string;
  thesis: string;
  lesson: string;
}

export interface JournalPrefill {
  id?: string;
  symbol: string;
  ticker: string;
  companyName: string;
  direction: 'LONG' | 'SHORT';
  timeframe: ObTimeframe;
  setupType: ObJournalSetupType;
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  exitPrice?: number | null;
  quantity?: number;
  status?: 'OPEN' | 'CLOSED';
  entryDate?: string;
  exitDate?: string;
  thesis?: string;
  lesson?: string;
}

export interface BookmarkCandidateInput {
  symbol: string;
  ticker: string;
  companyName: string;
  sector: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  activeOrderBlock?: {
    low: number;
    high: number;
    midpoint: number;
    type: 'BULLISH' | 'BEARISH';
  } | null;
  tradePlan?: ObChartResponse['tradePlan'];
  liquidityTrapLabel?: string;
}

export interface PaperAlgoSetupInput {
  symbol: string;
  ticker: string;
  companyName: string;
  timeframe: ObTimeframe;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  setupLabel: string;
}

export const TIMEFRAMES: Array<{ key: ObTimeframe; label: string }> = [
  { key: '5m', label: '5m' },
  { key: '15m', label: '15m' },
  { key: '1h', label: '1H' },
  { key: '1d', label: 'Daily' },
];

export const SETUP_TYPE_LABELS: Record<ObJournalSetupType, string> = {
  BULLISH_OB: 'Bullish OB Retest',
  BEARISH_OB: 'Bearish OB Retest',
  LIQUIDITY_SWEEP: 'Liquidity Sweep Reversal',
  FVG_BOS: 'FVG Fill + BOS',
};

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function computePnlAndR(
  direction: 'LONG' | 'SHORT',
  entry: number,
  stop: number,
  exit: number | null,
  qty: number
): { realizedPnl: number; rMultiple: number } {
  if (
    exit === null ||
    !Number.isFinite(exit) ||
    exit <= 0 ||
    !Number.isFinite(entry) ||
    entry <= 0
  ) {
    return { realizedPnl: 0, rMultiple: 0 };
  }
  const diff = direction === 'LONG' ? exit - entry : entry - exit;
  const realizedPnl = Number((diff * Math.max(1, qty)).toFixed(2));
  const riskPerShare = Math.abs(entry - stop);
  const rMultiple = riskPerShare > 0.001 ? Number((diff / riskPerShare).toFixed(2)) : 0;
  return { realizedPnl, rMultiple };
}

export function formatCompactInr(val: number): string {
  const abs = Math.abs(val);
  const sign = val >= 0 ? '+' : '-';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}
