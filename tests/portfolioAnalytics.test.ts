import { describe, expect, it } from 'vitest';
import {
  computePortfolioDiagnostics,
  enrichHoldings,
  formatINR,
  formatPercent,
} from '../src/utils/portfolioAnalytics';
import type { HoldingRecord, MarketQuote } from '../src/types/market';

const MOCK_HOLDINGS: HoldingRecord[] = [
  {
    id: 'h1',
    userId: 'u1',
    symbol: 'RELIANCE.NS',
    companyName: 'Reliance Industries Ltd',
    exchange: 'NSE',
    sector: 'Energy & Telecom',
    quantity: 10,
    avgBuyPrice: 2500,
    buyDate: '2025-01-15',
    notes: '',
    source: 'manual',
  },
  {
    id: 'h2',
    userId: 'u1',
    symbol: 'TCS.NS',
    companyName: 'Tata Consultancy Services Ltd',
    exchange: 'NSE',
    sector: 'IT Services',
    quantity: 5,
    avgBuyPrice: 4000,
    buyDate: '2025-02-01',
    notes: '',
    source: 'manual',
  },
];

const MOCK_QUOTES: Record<string, MarketQuote> = {
  'RELIANCE.NS': {
    symbol: 'RELIANCE.NS',
    ticker: 'RELIANCE',
    shortName: 'Reliance Industries Ltd',
    exchange: 'NSE',
    sector: 'Energy & Telecom',
    capCategory: 'Large Cap',
    price: 3000,
    previousClose: 2950,
    change: 50,
    changePercent: 1.69,
    dayHigh: 3020,
    dayLow: 2940,
    fiftyTwoWeekHigh: 3200,
    fiftyTwoWeekLow: 2300,
    volume: 10_000_000,
    avgVolume20d: 8_000_000,
    volumeRatio: 1.25,
    sma50: 2850,
    sma200: 2700,
    rsi14: 61,
    return1M: 4.5,
    return3M: 9.2,
    return6M: 14.0,
    return1Y: 20.0,
    peRatio: 26,
    roce: 12,
    debtToEquity: 0.4,
    beta: 1.05,
    annualDividendPerShare: 10,
    dividendYield: 0.33,
    lastDividendDate: '2025-08-15',
    lastDividendAmount: 10,
    dividendPayoutCount1Y: 1,
    marketState: 'REGULAR',
    updatedAt: '2026-12-11T05:00:00.000Z',
  },
  'TCS.NS': {
    symbol: 'TCS.NS',
    ticker: 'TCS',
    shortName: 'Tata Consultancy Services Ltd',
    exchange: 'NSE',
    sector: 'IT Services',
    capCategory: 'Large Cap',
    price: 3600,
    previousClose: 3650,
    change: -50,
    changePercent: -1.37,
    dayHigh: 3660,
    dayLow: 3580,
    fiftyTwoWeekHigh: 4500,
    fiftyTwoWeekLow: 3400,
    volume: 2_000_000,
    avgVolume20d: 2_200_000,
    volumeRatio: 0.91,
    sma50: 3800,
    sma200: 3950,
    rsi14: 38,
    return1M: -5.2,
    return3M: -8.0,
    return6M: -12.0,
    return1Y: -10.0,
    peRatio: 28,
    roce: 55,
    debtToEquity: 0.05,
    beta: 0.85,
    annualDividendPerShare: 60,
    dividendYield: 1.67,
    lastDividendDate: '2025-10-18',
    lastDividendAmount: 15,
    dividendPayoutCount1Y: 4,
    marketState: 'REGULAR',
    updatedAt: '2026-12-11T05:00:00.000Z',
  },
};

describe('src/utils/portfolioAnalytics', () => {
  it('enriches holdings and computes accurate P&L, weights, and diagnostics', () => {
    const enriched = enrichHoldings(MOCK_HOLDINGS, MOCK_QUOTES);
    expect(enriched).toHaveLength(2);

    const rel = enriched.find((h) => h.symbol === 'RELIANCE.NS')!;
    const tcs = enriched.find((h) => h.symbol === 'TCS.NS')!;

    expect(rel.investedValue).toBe(25000);
    expect(rel.currentValue).toBe(30000);
    expect(rel.totalPnl).toBe(5000);
    expect(rel.totalPnlPercent).toBe(20);

    expect(tcs.investedValue).toBe(20000);
    expect(tcs.currentValue).toBe(18000);
    expect(tcs.totalPnl).toBe(-2000);
    expect(tcs.totalPnlPercent).toBe(-10);

    const diag = computePortfolioDiagnostics(enriched);
    expect(diag.totalInvested).toBe(45000);
    expect(diag.totalCurrent).toBe(48000);
    expect(diag.totalPnl).toBe(3000);
    expect(diag.sectorBreakdown).toHaveLength(2);
  });

  it('formats INR and percentage strings consistently', () => {
    expect(formatINR(125000)).toContain('₹');
    expect(formatINR(125000, true)).toContain('L');
    expect(formatPercent(12.34)).toBe('+12.34%');
    expect(formatPercent(-5.5)).toBe('-5.50%');
    expect(formatPercent(null)).toBe('—');
  });
});
