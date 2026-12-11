import { describe, expect, it } from 'vitest';
import {
  CONFIDENCE_ALGORITHM_VERSION,
  computeConfidenceBreakdown,
} from '../server/confidenceEngineService.ts';
import {
  computeCalibrationReport,
  evaluateSignalValidationTier,
  runDeterministicValidationSuite,
} from '../server/historicalBacktestService.ts';
import {
  evaluateTieredExitLoadPct,
  resolveSchemeCostProfile,
} from '../server/schemeMetadataCatalog.ts';
import type { BacktestSignalRecord } from '../src/types/market.ts';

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
      fundamentalDataDate: '2026-12-11',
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
    expect(bullish.algorithmVersion).toBe(CONFIDENCE_ALGORITHM_VERSION);
    expect(bullish.dataCompletenessPct).toBe(100);
    expect(bullish.inputsAvailable).toBe(12);
    expect(bullish.inputsTotal).toBe(12);
    expect(bullish.fundamentalDataDate).toBe('2026-12-11');
  });

  it('tracks partial input completeness accurately when fundamental ratios are missing', () => {
    const partial = computeConfidenceBreakdown({
      price: 500,
      sma50: 480,
      sma200: 450,
      rsi14: 55,
      volumeRatio: 1.0,
      return1M: 4.0,
      return6M: 12.0,
      niftyReturn6M: 6.0,
      sector: 'Industrials',
      fundamentalsSource: 'catalog_fallback',
      fundamentalDataDate: null,
      fundamentals: {
        trailingPE: 25,
        roePct: null,
        roceProxyPct: null,
        revenueGrowthPct: null,
        earningsGrowthPct: null,
        operatingMarginPct: null,
        debtToEquity: null,
      },
    });

    expect(partial.inputsAvailable).toBe(7);
    expect(partial.inputsTotal).toBe(12);
    expect(partial.dataCompletenessPct).toBe(58);
    expect(partial.fundamentalDataDate).toBeNull();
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

describe('server/historicalBacktestService self-test & calibration integrity', () => {
  it('passes all deterministic walk-forward backtest invariants', () => {
    const report = runDeterministicValidationSuite();
    expect(report.failed).toBe(0);
    expect(report.passed).toBeGreaterThan(0);
    expect(report.cases.length).toBe(report.passed);
    for (const c of report.cases) {
      expect(c.pass).toBe(true);
    }
  });

  it('distinguishes Evidence-Backed BUY vs Low-Validation BUY based on sample size, edge, and completeness', () => {
    const strong = evaluateSignalValidationTier({
      calibratedWinProb3M: 64,
      bucketOosCount: 45,
      stockEdgeTier: 'Strong',
      dataCompletenessPct: 92,
    });
    expect(strong.validationTier).toBe('EVIDENCE_BACKED');

    const smallSample = evaluateSignalValidationTier({
      calibratedWinProb3M: 72,
      bucketOosCount: 18,
      stockEdgeTier: 'Strong',
      dataCompletenessPct: 100,
    });
    expect(smallSample.validationTier).toBe('LOW_VALIDATION');
    expect(smallSample.validationReason).toContain('n=18 < 30');

    const weakEdge = evaluateSignalValidationTier({
      calibratedWinProb3M: 60,
      bucketOosCount: 52,
      stockEdgeTier: 'Weak',
      dataCompletenessPct: 100,
    });
    expect(weakEdge.validationTier).toBe('LOW_VALIDATION');
    expect(weakEdge.validationReason).toContain('Weak 10Y');

    const incompleteData = evaluateSignalValidationTier({
      calibratedWinProb3M: 62,
      bucketOosCount: 40,
      stockEdgeTier: 'Moderate',
      dataCompletenessPct: 60,
    });
    expect(incompleteData.validationTier).toBe('LOW_VALIDATION');
    expect(incompleteData.validationReason).toContain('60% < 75%');
  });

  it('isolates OOS bucket excess return from TRAIN observations and bounds 95% Wilson CI', () => {
    const makeSig = (
      id: string,
      split: 'TRAIN' | 'OOS',
      won: boolean,
      excessReturnPct: number
    ): BacktestSignalRecord => ({
      id,
      symbol: 'TEST.NS',
      ticker: 'TEST',
      companyName: 'Test Ltd',
      sector: 'IT Services',
      signalDate: split === 'TRAIN' ? '2022-06-01' : '2025-06-01',
      entryDate: split === 'TRAIN' ? '2022-06-02' : '2025-06-02',
      entryPrice: 100,
      signalClosePrice: 100,
      verdict: 'BUY',
      conviction: 'High',
      rawConfidence: 78,
      calibratedProb3M: null,
      targetPrice: 118,
      stopLossPrice: 91,
      rsi14: 60,
      betaEst: 1.0,
      split,
      outcomes: {
        '63': {
          horizonDays: 63,
          horizonLabel: '3M',
          status: 'HORIZON_EXPIRED',
          firstHit: 'NONE',
          exitDate: '2025-09-01',
          exitPrice: won ? 110 : 95,
          daysHeld: 63,
          grossPriceReturnPct: won ? 10 : -5,
          netPriceReturnPct: won ? 9.7 : -5.3,
          grossTotalReturnPct: won ? 10 : -5,
          netTotalReturnPct: won ? 9.7 : -5.3,
          niftyReturnPct: 2,
          excessReturnPct,
          maxDrawdownPct: 3,
          maxFavorableExcursionPct: 12,
          won,
          exitAvoidedLoss: null,
        },
      },
    });

    const signals: BacktestSignalRecord[] = [
      // TRAIN signals have huge +50% excess return — should NOT contaminate OOS avgExcessReturnPct
      makeSig('t1', 'TRAIN', true, 50),
      makeSig('t2', 'TRAIN', true, 50),
      // OOS signals have -2% excess return
      makeSig('o1', 'OOS', true, -2),
      makeSig('o2', 'OOS', false, -2),
      makeSig('o3', 'OOS', true, -2),
      makeSig('o4', 'OOS', false, -2),
    ];

    const report = computeCalibrationReport(signals, 63, '3M');
    const bucket75_85 = report.buckets.find((b) => b.bucketLabel === '75–85');
    expect(bucket75_85).toBeDefined();
    expect(bucket75_85!.oosCount).toBe(4);
    expect(bucket75_85!.avgExcessReturnPct).toBe(-2);
    expect(bucket75_85!.oosCiLowPct).not.toBeNull();
    expect(bucket75_85!.oosCiHighPct).not.toBeNull();
    expect(bucket75_85!.oosCiLowPct!).toBeLessThan(50);
    expect(bucket75_85!.oosCiHighPct!).toBeGreaterThan(50);
  });
});
