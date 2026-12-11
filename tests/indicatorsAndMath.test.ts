import { describe, expect, it } from 'vitest';
import { clamp, clampRounded, mean, round2, roundTo, stdDev } from '../server/lib/math.ts';
import { computeEMA, computeRSI14, computeSMA, computeSMALatest } from '../server/lib/indicators.ts';

describe('server/lib/math', () => {
  it('clamps values cleanly and handles NaN/Infinity', () => {
    expect(clamp(50, 0, 100)).toBe(50);
    expect(clamp(-12, 0, 100)).toBe(0);
    expect(clamp(150, 0, 100)).toBe(100);
    expect(clamp(Number.NaN, 5, 10)).toBe(5);
  });

  it('rounds numbers to 2 or custom decimals', () => {
    expect(round2(12.346)).toBe(12.35);
    expect(round2(12.344)).toBe(12.34);
    expect(roundTo(1.23456, 3)).toBe(1.235);
    expect(clampRounded(12.349, 0, 10, 2)).toBe(10);
  });

  it('computes mean and population stdDev', () => {
    expect(mean([])).toBe(0);
    expect(mean([10, 20, 30])).toBe(20);
    expect(stdDev([10])).toBe(0);
    expect(round2(stdDev([2, 4, 4, 4, 5, 5, 7, 9]))).toBe(2);
  });
});

describe('server/lib/indicators', () => {
  it('computes SMA series and latest SMA accurately', () => {
    const values = [10, 20, 30, 40, 50];
    expect(computeSMA(values, 3)).toEqual([null, null, 20, 30, 40]);
    expect(computeSMALatest(values, 3)).toBe(40);
    expect(computeSMALatest(values, 10)).toBeNull();
  });

  it('computes EMA series with expected seed and smoothing', () => {
    const values = [10, 11, 12, 13, 14];
    const ema3 = computeEMA(values, 3);
    expect(ema3[0]).toBeNull();
    expect(ema3[1]).toBeNull();
    expect(ema3[2]).toBe(11);
    expect(ema3[3]).toBe(12);
    expect(ema3[4]).toBe(13);
  });

  it('computes Wilder RSI-14 for monotonic uptrend, downtrend, and short series', () => {
    expect(computeRSI14([100, 101, 102])).toBeNull();

    const up = Array.from({ length: 20 }, (_, i) => 100 + i * 2);
    expect(computeRSI14(up)).toBe(100);

    const down = Array.from({ length: 20 }, (_, i) => 200 - i * 2);
    expect(computeRSI14(down)).toBe(0);

    const oscillating = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? 100 : 102));
    const rsi = computeRSI14(oscillating);
    expect(rsi).not.toBeNull();
    expect(rsi!).toBeGreaterThan(45);
    expect(rsi!).toBeLessThan(55);
  });
});
