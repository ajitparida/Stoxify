import { describe, expect, it } from 'vitest';
import { computeConfidenceBreakdown } from '../server/confidenceEngineService.ts';
import { runDeterministicValidationSuite } from '../server/historicalBacktestService.ts';
import {
  evaluateTieredExitLoadPct,
  resolveSchemeCostProfile,
} from '../server/schemeMetadataCatalog.ts';

describe('server/confidenceEngineService', () => {
  it('scores strong uptrend + healthy fundamentals much higher than broken downtrend', () => {
    const bullish = computeConfidenceBreakdown({
      price: 1500,
      sma50: 1420,
      sma200: 1280,
      fiftyTwoWeekHigh: 1540,
      fiftyTwoWeekLow: 1020,
      rsi14: 58,
      volumeRatio: 1.45,
      return1M: 7.5,
      return3M: 16.2,
      return6M: 28.4,
      niftyReturn1M: 2.0,
      niftyReturn3M: 5.0,
      niftyReturn6M: 10.0,
      sector: 'IT Services',
      applyRiskDeductions: true,
      fundamentalsSource: 'live_yahoo',
      fundamentals: {
        trailingPE: 24,
        forwardPE: 21,
        roePct: 26,
        roceProxyPct: 30,
        revenueGrowthPct: 16,
        earningsGrowthPct: 20,
        operatingMarginPct: 22,
        debtToEquity: 0.1,
      },
    });

    const bearish = computeConfidenceBreakdown({
      price: 820,
      sma50: 960,
      sma200: 1120,
      fiftyTwoWeekHigh: 1380,
      fiftyTwoWeekLow: 800,
      rsi14: 28,
      volumeRatio: 0.65,
      return1M: -14.2,
      return3M: -22.5,
      return6M: -31.0,
      niftyReturn1M: 2.0,
      niftyReturn3M: 5.0,
      niftyReturn6M: 10.0,
      sector: 'Metals',
      applyRiskDeductions: true,
      fundamentalsSource: 'live_yahoo',
      fundamentals: {
        trailingPE: 72,
        roePct: 4,
        roceProxyPct: 5,
        revenueGrowthPct: -12,
        earningsGrowthPct: -28,
        operatingMarginPct: 4,
        debtToEquity: 2.8,
      },
    });

    expect(bullish.overallScore).toBeGreaterThanOrEqual(70);
    expect(bullish.overallScore).toBeLessThanOrEqual(100);
    expect(bearish.overallScore).toBeGreaterThanOrEqual(0);
    expect(bearish.overallScore).toBeLessThan(45);
    expect(bullish.overallScore).toBeGreaterThan(bearish.overallScore + 25);
  });
});

describe('server/schemeMetadataCatalog', () => {
  it('assigns lower Direct TER than Regular TER and detects ELSS lock-in', () => {
    const direct = resolveSchemeCostProfile({
      schemeCode: '999999',
      schemeName: 'Sample Flexi Cap Direct Growth',
      category: 'Flexi Cap',
      planType: 'Direct',
    });
    const regular = resolveSchemeCostProfile({
      schemeCode: '999999',
      schemeName: 'Sample Flexi Cap Regular Growth',
      category: 'Flexi Cap',
      planType: 'Regular',
    });
    expect(direct.terPct).toBeLessThan(regular.terPct);

    const elss = resolveSchemeCostProfile({
      schemeCode: '999998',
      schemeName: 'Sample ELSS Tax Saver Direct Growth',
      category: 'ELSS',
      planType: 'Direct',
    });
    expect(elss.isElssLockIn).toBe(true);
    expect(elss.exitLoadWindowDays).toBe(1095);
  });

  it('evaluates tiered exit-load windows accurately', () => {
    const tiers = [
      { maxDays: 365, ratePct: 2.0 },
      { maxDays: 730, ratePct: 1.0 },
    ];
    expect(evaluateTieredExitLoadPct(tiers, 100)).toBe(2.0);
    expect(evaluateTieredExitLoadPct(tiers, 365)).toBe(2.0);
    expect(evaluateTieredExitLoadPct(tiers, 500)).toBe(1.0);
    expect(evaluateTieredExitLoadPct(tiers, 731)).toBe(0);
    expect(evaluateTieredExitLoadPct([], 10)).toBe(0);
  });
});

describe('server/historicalBacktestService self-test', () => {
  it('passes all deterministic walk-forward backtest invariants', () => {
    const report = runDeterministicValidationSuite();
    expect(report.failed).toBe(0);
    expect(report.passed).toBeGreaterThan(0);
    expect(report.cases.length).toBe(report.passed);
    for (const c of report.cases) {
      expect(c.pass).toBe(true);
    }
  });
});
