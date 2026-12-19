import { simulateSignalExecution } from './backtestSignalEngine.ts';
import type { HistoricalDailyBar } from './backtestTypesAndMath.ts';

/**
 * Deterministic Synthetic Financial Validation Suite (9 required fixtures).
 * Verifies zero look-ahead, T+1 open fill, STOP_FIRST tie-breaking, gap-down execution,
 * dividend total return, split continuity, and PENDING forward window handling.
 */
export function runDeterministicValidationSuite(): {
  passed: number;
  failed: number;
  cases: Array<{ name: string; pass: boolean; detail: string }>;
} {
  const cases: Array<{ name: string; pass: boolean; detail: string }> = [];

  const makeDate = (idx: number): string => {
    const d = new Date(Date.UTC(2024, 0, 2 + idx));
    return d.toISOString().slice(0, 10);
  };

  const flatNifty = new Map<string, number>();
  for (let i = 0; i < 120; i++) flatNifty.set(makeDate(i), 20000);

  // 1. Continuously rising stock -> TARGET_HIT
  {
    const bars: HistoricalDailyBar[] = Array.from({ length: 40 }, (_, i) => {
      const px = 100 + i * 2;
      return {
        date: makeDate(i),
        timestamp: i,
        open: px,
        high: px + 1,
        low: px - 0.5,
        close: px + 0.5,
        adjClose: px + 0.5,
        volume: 1000,
      };
    });
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 112,
      stopLossPrice: 92,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 15,
      niftyByDate: flatNifty,
    });
    const pass =
      res.status === 'TARGET_HIT' &&
      res.firstHit === 'TARGET' &&
      res.exitPrice === 112 &&
      (res.netPriceReturnPct ?? 0) > 9.3 &&
      (res.netPriceReturnPct ?? 0) < 9.7;
    cases.push({
      name: '1. Continuously rising stock hits TARGET on T+1 entry',
      pass,
      detail: `status=${res.status}, exit=${res.exitPrice}, net=${res.netPriceReturnPct}%`,
    });
  }

  // 2. Continuously falling stock -> STOP_HIT
  {
    const bars: HistoricalDailyBar[] = Array.from({ length: 40 }, (_, i) => {
      const px = Math.max(20, 100 - i * 2);
      return {
        date: makeDate(i),
        timestamp: i,
        open: px,
        high: px + 0.5,
        low: px - 1,
        close: px - 0.5,
        adjClose: px - 0.5,
        volume: 1000,
      };
    });
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 115,
      stopLossPrice: 90,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 15,
      niftyByDate: flatNifty,
    });
    const pass =
      res.status === 'STOP_HIT' && res.firstHit === 'STOP' && (res.netPriceReturnPct ?? 0) < -7;
    cases.push({
      name: '2. Continuously falling stock hits STOP_LOSS',
      pass,
      detail: `status=${res.status}, exit=${res.exitPrice}, net=${res.netPriceReturnPct}%`,
    });
  }

  // 3. Target hit before stop
  {
    const bars: HistoricalDailyBar[] = [
      { date: makeDate(0), timestamp: 0, open: 100, high: 101, low: 99, close: 100, adjClose: 100, volume: 1000 },
      { date: makeDate(1), timestamp: 1, open: 100, high: 104, low: 98, close: 103, adjClose: 103, volume: 1000 },
      { date: makeDate(2), timestamp: 2, open: 104, high: 116, low: 103, close: 114, adjClose: 114, volume: 1000 },
      { date: makeDate(3), timestamp: 3, open: 112, high: 113, low: 85, close: 88, adjClose: 88, volume: 1000 },
    ];
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 115,
      stopLossPrice: 90,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 0,
      niftyByDate: flatNifty,
    });
    const pass = res.status === 'TARGET_HIT' && res.exitDate === makeDate(2) && res.exitPrice === 115;
    cases.push({
      name: '3. Target hit before subsequent stop drop',
      pass,
      detail: `status=${res.status}, exitDate=${res.exitDate}, exitPrice=${res.exitPrice}`,
    });
  }

  // 4. Stop hit before subsequent target rally
  {
    const bars: HistoricalDailyBar[] = [
      { date: makeDate(0), timestamp: 0, open: 100, high: 101, low: 99, close: 100, adjClose: 100, volume: 1000 },
      { date: makeDate(1), timestamp: 1, open: 100, high: 102, low: 89, close: 92, adjClose: 92, volume: 1000 },
      { date: makeDate(2), timestamp: 2, open: 95, high: 120, low: 95, close: 118, adjClose: 118, volume: 1000 },
    ];
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 115,
      stopLossPrice: 90,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 0,
      niftyByDate: flatNifty,
    });
    const pass = res.status === 'STOP_HIT' && res.exitDate === makeDate(1) && res.exitPrice === 90;
    cases.push({
      name: '4. Stop hit before subsequent rally',
      pass,
      detail: `status=${res.status}, exitDate=${res.exitDate}, exitPrice=${res.exitPrice}`,
    });
  }

  // 5. Same-bar dual hit -> conservative STOP_FIRST
  {
    const bars: HistoricalDailyBar[] = [
      { date: makeDate(0), timestamp: 0, open: 100, high: 101, low: 99, close: 100, adjClose: 100, volume: 1000 },
      { date: makeDate(1), timestamp: 1, open: 100, high: 118, low: 88, close: 105, adjClose: 105, volume: 1000 },
    ];
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 115,
      stopLossPrice: 90,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 0,
      niftyByDate: flatNifty,
    });
    const pass = res.status === 'BOTH_SAME_BAR' && res.firstHit === 'STOP' && res.exitPrice === 90;
    cases.push({
      name: '5. Same-candle dual hit resolves conservatively to STOP_FIRST',
      pass,
      detail: `status=${res.status}, firstHit=${res.firstHit}, exitPrice=${res.exitPrice}`,
    });
  }

  // 6. Overnight gap-down below stop fills at realistic gap open
  {
    const bars: HistoricalDailyBar[] = [
      { date: makeDate(0), timestamp: 0, open: 100, high: 101, low: 99, close: 100, adjClose: 100, volume: 1000 },
      { date: makeDate(1), timestamp: 1, open: 100, high: 102, low: 99, close: 101, adjClose: 101, volume: 1000 },
      { date: makeDate(2), timestamp: 2, open: 82, high: 86, low: 80, close: 84, adjClose: 84, volume: 1000 },
    ];
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 115,
      stopLossPrice: 90,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 0,
      niftyByDate: flatNifty,
    });
    const pass = res.status === 'STOP_HIT' && res.exitPrice === 82 && res.grossPriceReturnPct === -18;
    cases.push({
      name: '6. Overnight gap below stop fills at gap open (82 vs 90 stop)',
      pass,
      detail: `status=${res.status}, exitPrice=${res.exitPrice}, gross=${res.grossPriceReturnPct}%`,
    });
  }

  // 7. Split-adjusted continuity (already split-adjusted Yahoo series produces 0% phantom jump)
  {
    const bars: HistoricalDailyBar[] = Array.from({ length: 25 }, (_, i) => ({
      date: makeDate(i),
      timestamp: i,
      open: 500,
      high: 505,
      low: 495,
      close: 500,
      adjClose: 500,
      volume: 1000,
    }));
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 580,
      stopLossPrice: 450,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 0,
      niftyByDate: flatNifty,
    });
    const pass = res.status === 'HORIZON_EXPIRED' && res.grossPriceReturnPct === 0;
    cases.push({
      name: '7. Split-adjusted series shows zero phantom return jump',
      pass,
      detail: `status=${res.status}, grossPriceReturn=${res.grossPriceReturnPct}%`,
    });
  }

  // 8. Dividend Total Return > Price Return via adjClose compounding
  {
    const bars: HistoricalDailyBar[] = Array.from({ length: 25 }, (_, i) => ({
      date: makeDate(i),
      timestamp: i,
      open: 100,
      high: 101,
      low: 99,
      close: 100,
      // 4% dividend ex-date on bar 10 raises adjClose ratio from 0.96 -> 1.00
      adjClose: i < 10 ? 96 : 100,
      volume: 1000,
    }));
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 120,
      stopLossPrice: 85,
      horizonDays: 21,
      horizonLabel: '1M',
      costBps: 0,
      niftyByDate: flatNifty,
    });
    const pass =
      res.status === 'HORIZON_EXPIRED' &&
      res.grossPriceReturnPct === 0 &&
      (res.grossTotalReturnPct ?? 0) > 4.0;
    cases.push({
      name: '8. Dividend-adjusted Total Return captures yield above Price Return',
      pass,
      detail: `priceRet=${res.grossPriceReturnPct}%, totalRet=${res.grossTotalReturnPct}%`,
    });
  }

  // 9. Incomplete forward horizon returns PENDING & null won
  {
    const bars: HistoricalDailyBar[] = Array.from({ length: 15 }, (_, i) => ({
      date: makeDate(i),
      timestamp: i,
      open: 100,
      high: 103,
      low: 98,
      close: 101,
      adjClose: 101,
      volume: 1000,
    }));
    const res = simulateSignalExecution({
      bars,
      signalIdx: 0,
      verdict: 'BUY',
      targetPrice: 120,
      stopLossPrice: 85,
      horizonDays: 63,
      horizonLabel: '3M',
      costBps: 15,
      niftyByDate: flatNifty,
    });
    const pass = res.status === 'PENDING' && res.won === null && res.netTotalReturnPct === null;
    cases.push({
      name: '9. Incomplete forward window marked PENDING and excluded from win rate',
      pass,
      detail: `status=${res.status}, won=${String(res.won)}, netTotal=${String(res.netTotalReturnPct)}`,
    });
  }

  const passed = cases.filter((c) => c.pass).length;
  return { passed, failed: cases.length - passed, cases };
}
