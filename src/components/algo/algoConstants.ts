import type {
  AlgoComparator,
  AlgoIndicator,
  AlgoStrategyDraft,
  AlgoTimeframe,
} from '../../types/market';

export const QUICK_PROMPTS: Array<{ title: string; prompt: string }> = [
  {
    title: 'RSI Mean Reversion',
    prompt:
      'Buy RELIANCE, TCS, HDFCBANK, and INFY when RSI(14) drops below 38 while price stays above 200-DMA. Sell when RSI(14) rises above 68, with 4% stop-loss, 10% target, and 2.5% daily loss cap over 1Y.',
  },
  {
    title: 'EMA20 / SMA50 Golden Breakout',
    prompt:
      'Enter ICICIBANK, SBIN, LT, and BHARTIARTL on EMA 20 crossing above SMA 50 with volume surge above 1.4x 20D avg. Exit when RSI > 75, 5% stop-loss, 14% target, 3% trailing stop over 1Y.',
  },
  {
    title: 'Large-Cap Dip Buyer',
    prompt:
      'Buy TMPV, TITAN, SUNPHARMA, and BAJFINANCE on a 1.8% single-day dip when RSI(14) is below 48. Sell on RSI > 65, 3.5% stop-loss, 8% target, and 2% daily loss cap over 6M.',
  },
  {
    title: 'Trend Compounder',
    prompt:
      'Accumulate TRENT, BEL, HAL, and NTPC above SMA(50) with RSI(14) above 52 and positive 50-DMA slope. 6% stop-loss, 18% target, 4% trailing stop over 1Y.',
  },
];

export const INDICATOR_OPTIONS: Array<{
  value: AlgoIndicator;
  label: string;
  defaultThreshold: number;
}> = [
  { value: 'RSI_14', label: 'RSI (14)', defaultThreshold: 38 },
  { value: 'PRICE_VS_SMA50', label: 'Price vs SMA 50 (%)', defaultThreshold: 0 },
  { value: 'PRICE_VS_SMA200', label: 'Price vs SMA 200 (%)', defaultThreshold: 0 },
  { value: 'EMA20_VS_SMA50', label: 'EMA 20 vs SMA 50 (%)', defaultThreshold: 0 },
  { value: 'VOLUME_RATIO', label: 'Volume Ratio (x 20D)', defaultThreshold: 1.4 },
  { value: 'DAY_CHANGE_PCT', label: 'Bar Change (%)', defaultThreshold: -1.8 },
  { value: 'SMA50_SLOPE_PCT', label: 'SMA 50 Slope (%)', defaultThreshold: 0.5 },
];

export const COMPARATOR_OPTIONS: Array<{ value: AlgoComparator; label: string }> = [
  { value: 'LT', label: '<' },
  { value: 'LTE', label: '<=' },
  { value: 'GT', label: '>' },
  { value: 'GTE', label: '>=' },
  { value: 'CROSS_ABOVE', label: 'Crosses Above' },
  { value: 'CROSS_BELOW', label: 'Crosses Below' },
];

export const TIMEFRAME_OPTIONS: Array<{ value: AlgoTimeframe; label: string }> = [
  { value: '1d', label: '1D (5m)' },
  { value: '5d', label: '5D (15m)' },
  { value: '1mo', label: '1M (1D)' },
  { value: '6mo', label: '6M (1D)' },
  { value: '1y', label: '1Y (1D)' },
];

export function createDefaultDraft(): AlgoStrategyDraft {
  return {
    name: 'Nifty Bluechip RSI Mean Reversion',
    prompt: QUICK_PROMPTS[0].prompt,
    summary:
      'Enters large-cap NSE leaders when RSI(14) dips into oversold support above 200-DMA, protected by 4% stop-loss and 2.5% daily loss cap.',
    symbols: ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS'],
    timeframe: '1y',
    logicOperator: 'AND',
    entryConditions: [
      {
        id: 'entry_1',
        indicator: 'RSI_14',
        comparator: 'LT',
        threshold: 38,
        label: 'RSI(14) < 38',
      },
      {
        id: 'entry_2',
        indicator: 'PRICE_VS_SMA200',
        comparator: 'GT',
        threshold: 0,
        label: 'Price > SMA(200)',
      },
    ],
    exitConditions: [
      {
        id: 'exit_1',
        indicator: 'RSI_14',
        comparator: 'GT',
        threshold: 68,
        label: 'RSI(14) > 68',
      },
    ],
    virtualCapital: 1000000,
    allocationPercent: 25,
    stopLossPct: 4,
    takeProfitPct: 10,
    trailingStopPct: 0,
    maxOpenPositions: 4,
    dailyLossCapPct: 2.5,
    slippageBps: 10,
  };
}

export function buildConditionLabel(
  indicator: AlgoIndicator,
  comparator: AlgoComparator,
  threshold: number
): string {
  const compMap: Record<AlgoComparator, string> = {
    LT: '<',
    LTE: '<=',
    GT: '>',
    GTE: '>=',
    CROSS_ABOVE: 'crosses above',
    CROSS_BELOW: 'crosses below',
  };
  if (indicator === 'RSI_14') return `RSI(14) ${compMap[comparator]} ${threshold}`;
  if (indicator === 'PRICE_VS_SMA50') {
    return threshold === 0
      ? `Price ${compMap[comparator]} SMA(50)`
      : `Price vs SMA(50) ${compMap[comparator]} ${threshold}%`;
  }
  if (indicator === 'PRICE_VS_SMA200') {
    return threshold === 0
      ? `Price ${compMap[comparator]} SMA(200)`
      : `Price vs SMA(200) ${compMap[comparator]} ${threshold}%`;
  }
  if (indicator === 'EMA20_VS_SMA50') {
    return threshold === 0
      ? `EMA(20) ${compMap[comparator]} SMA(50)`
      : `EMA(20) vs SMA(50) ${compMap[comparator]} ${threshold}%`;
  }
  if (indicator === 'VOLUME_RATIO') return `Volume ${compMap[comparator]} ${threshold}x 20D avg`;
  if (indicator === 'DAY_CHANGE_PCT') return `Bar Change ${compMap[comparator]} ${threshold}%`;
  return `SMA(50) Slope ${compMap[comparator]} ${threshold}%`;
}
