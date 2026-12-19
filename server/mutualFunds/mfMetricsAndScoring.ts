import type {
  MfNavPoint,
  MfPlanType,
  MfReportGrade,
} from '../../src/types/market.ts';

const RISK_FREE_ANNUAL_RATE = 0.065; // India 10Y / T-Bill proxy 6.5%

export function findPointAtOrBefore(
  points: Array<{ timestamp: number; nav?: number; close?: number }>,
  targetTs: number
): number | null {
  if (points.length === 0) return null;
  let lo = 0;
  let hi = points.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].timestamp <= targetTs) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best < 0) return null;
  // Reject if nearest older observation is > 25 days away from target horizon
  if (targetTs - points[best].timestamp > 25 * 86400 * 1000) return null;
  const pt = points[best];
  return pt.nav ?? pt.close ?? null;
}

export function computeCagr(
  points: Array<{ timestamp: number; nav?: number; close?: number }>,
  years: number
): number | null {
  if (points.length < 30) return null;
  const last = points[points.length - 1];
  const latestVal = last.nav ?? last.close ?? 0;
  if (latestVal <= 0) return null;
  const targetTs = last.timestamp - years * 365.25 * 86400 * 1000;
  const pastVal = findPointAtOrBefore(points, targetTs);
  if (!pastVal || pastVal <= 0) return null;
  const cagr = (Math.pow(latestVal / pastVal, 1 / years) - 1) * 100;
  return Number(cagr.toFixed(2));
}

export function computeRiskMetrics(
  fundPoints: Array<{ date: string; timestamp: number; nav: number }>,
  benchmarkPoints: Array<{ date: string; timestamp: number; close: number }>,
  isDebt: boolean
): {
  alpha3Y: number | null;
  beta: number | null;
  sharpeRatio: number | null;
  maxDrawdown: number | null;
  downsideCapture: number | null;
  rollingBeatRate: number | null;
  benchReturn1Y: number | null;
  benchReturn3Y: number | null;
  benchReturn5Y: number | null;
} {
  if (fundPoints.length < 60) {
    return {
      alpha3Y: null,
      beta: null,
      sharpeRatio: null,
      maxDrawdown: null,
      downsideCapture: null,
      rollingBeatRate: null,
      benchReturn1Y: null,
      benchReturn3Y: null,
      benchReturn5Y: null,
    };
  }

  const latestTs = fundPoints[fundPoints.length - 1].timestamp;
  const threeYearsAgo = latestTs - 3 * 365.25 * 86400 * 1000;
  const windowPoints = fundPoints.filter((p) => p.timestamp >= threeYearsAgo);
  const series = windowPoints.length >= 60 ? windowPoints : fundPoints;

  // Daily simple returns + Max Drawdown
  const dailyReturns: number[] = [];
  let peak = series[0].nav;
  let maxDd = 0;
  for (let i = 1; i < series.length; i += 1) {
    const prev = series[i - 1].nav;
    const curr = series[i].nav;
    if (curr > peak) peak = curr;
    const dd = ((curr - peak) / peak) * 100;
    if (dd < maxDd) maxDd = dd;
    if (prev > 0) dailyReturns.push((curr - prev) / prev);
  }

  const meanDaily =
    dailyReturns.length > 0
      ? dailyReturns.reduce((s, r) => s + r, 0) / dailyReturns.length
      : 0;
  const varianceDaily =
    dailyReturns.length > 1
      ? dailyReturns.reduce((s, r) => s + (r - meanDaily) ** 2, 0) / (dailyReturns.length - 1)
      : 0;
  const annVol = Math.sqrt(varianceDaily) * Math.sqrt(252);
  const annReturn = meanDaily * 252;
  const sharpeRatio =
    annVol > 0.005 ? Number(((annReturn - RISK_FREE_ANNUAL_RATE) / annVol).toFixed(2)) : null;
  const maxDrawdown = Number(maxDd.toFixed(2));

  // If Debt fund, benchmark against 6.8% stable fixed income baseline
  if (isDebt || benchmarkPoints.length < 60) {
    const r3 = computeCagr(fundPoints, 3);
    const r1 = computeCagr(fundPoints, 1);
    const alpha = r3 !== null ? Number((r3 - 6.8).toFixed(2)) : null;
    return {
      alpha3Y: alpha,
      beta: isDebt ? 0.12 : null,
      sharpeRatio,
      maxDrawdown,
      downsideCapture: isDebt ? 18 : null,
      rollingBeatRate: r1 !== null ? (r1 >= 6.8 ? 78 : 42) : null,
      benchReturn1Y: isDebt ? 6.8 : null,
      benchReturn3Y: isDebt ? 6.8 : null,
      benchReturn5Y: isDebt ? 6.8 : null,
    };
  }

  const benchReturn1Y = computeCagr(benchmarkPoints, 1);
  const benchReturn3Y = computeCagr(benchmarkPoints, 3);
  const benchReturn5Y = computeCagr(benchmarkPoints, 5);

  // Build monthly snapshots over past 3Y for Beta, Downside Capture, and 1Y Rolling Beat Rate
  const benchMap = new Map<string, number>();
  for (const b of benchmarkPoints) {
    benchMap.set(b.date.slice(0, 7), b.close);
  }
  const fundMonthMap = new Map<string, number>();
  for (const f of fundPoints) {
    fundMonthMap.set(f.date.slice(0, 7), f.nav);
  }

  const commonMonths = Array.from(fundMonthMap.keys())
    .filter((ym) => benchMap.has(ym))
    .sort();

  // Monthly returns over last 36 months
  const recentMonths = commonMonths.slice(-37);
  const fundMonthly: number[] = [];
  const benchMonthly: number[] = [];
  for (let i = 1; i < recentMonths.length; i += 1) {
    const fPrev = fundMonthMap.get(recentMonths[i - 1])!;
    const fCurr = fundMonthMap.get(recentMonths[i])!;
    const bPrev = benchMap.get(recentMonths[i - 1])!;
    const bCurr = benchMap.get(recentMonths[i])!;
    if (fPrev > 0 && bPrev > 0) {
      fundMonthly.push((fCurr - fPrev) / fPrev);
      benchMonthly.push((bCurr - bPrev) / bPrev);
    }
  }

  let beta: number | null = null;
  let downsideCapture: number | null = null;
  if (fundMonthly.length >= 12) {
    const meanF = fundMonthly.reduce((a, b) => a + b, 0) / fundMonthly.length;
    const meanB = benchMonthly.reduce((a, b) => a + b, 0) / benchMonthly.length;
    let cov = 0;
    let varB = 0;
    for (let i = 0; i < fundMonthly.length; i += 1) {
      cov += (fundMonthly[i] - meanF) * (benchMonthly[i] - meanB);
      varB += (benchMonthly[i] - meanB) ** 2;
    }
    beta = varB > 0 ? Number(Math.max(0.2, Math.min(1.8, cov / varB)).toFixed(2)) : 1.0;

    let downFundSum = 0;
    let downBenchSum = 0;
    let downCount = 0;
    for (let i = 0; i < benchMonthly.length; i += 1) {
      if (benchMonthly[i] < 0) {
        downFundSum += fundMonthly[i];
        downBenchSum += benchMonthly[i];
        downCount += 1;
      }
    }
    if (downCount >= 3 && downBenchSum < 0) {
      downsideCapture = Number(((downFundSum / downBenchSum) * 100).toFixed(1));
    }
  }

  // Rolling 12M beat rate over last 36 months
  let beatWins = 0;
  let beatTotal = 0;
  for (let i = 12; i < recentMonths.length; i += 1) {
    const fStart = fundMonthMap.get(recentMonths[i - 12])!;
    const fEnd = fundMonthMap.get(recentMonths[i])!;
    const bStart = benchMap.get(recentMonths[i - 12])!;
    const bEnd = benchMap.get(recentMonths[i])!;
    if (fStart > 0 && bStart > 0) {
      const f1y = fEnd / fStart - 1;
      const b1y = bEnd / bStart - 1;
      if (f1y >= b1y) beatWins += 1;
      beatTotal += 1;
    }
  }
  const rollingBeatRate = beatTotal >= 4 ? Math.round((beatWins / beatTotal) * 100) : null;

  const fund3Y = computeCagr(fundPoints, 3);
  let alpha3Y: number | null = null;
  if (fund3Y !== null && benchReturn3Y !== null) {
    const effectiveBeta = beta ?? 1;
    const expected =
      RISK_FREE_ANNUAL_RATE * 100 +
      effectiveBeta * (benchReturn3Y - RISK_FREE_ANNUAL_RATE * 100);
    alpha3Y = Number((fund3Y - expected).toFixed(2));
  }

  return {
    alpha3Y,
    beta,
    sharpeRatio,
    maxDrawdown,
    downsideCapture,
    rollingBeatRate,
    benchReturn1Y,
    benchReturn3Y,
    benchReturn5Y,
  };
}

export function computeReportCardScores(params: {
  alpha3Y: number | null;
  sharpeRatio: number | null;
  downsideCapture: number | null;
  rollingBeatRate: number | null;
  return1Y: number | null;
  benchmarkReturn1Y: number | null;
  planType: MfPlanType;
  isDebt: boolean;
}): {
  consistencyScore: number;
  downsideProtectionScore: number;
  grade: MfReportGrade;
} {
  let consistency = 58;
  if (params.rollingBeatRate !== null) {
    consistency = Math.round(
      params.rollingBeatRate * 0.65 +
        (params.alpha3Y !== null ? Math.max(0, Math.min(35, 18 + params.alpha3Y * 2.5)) : 18)
    );
  } else if (params.return1Y !== null && params.benchmarkReturn1Y !== null) {
    consistency = Math.round(55 + (params.return1Y - params.benchmarkReturn1Y) * 2.5);
  }
  consistency = Math.max(18, Math.min(98, consistency));

  let downside = 64;
  if (params.downsideCapture !== null) {
    // Lower downside capture = stronger downside protection
    downside = Math.round(135 - params.downsideCapture * 0.72);
  } else if (params.sharpeRatio !== null) {
    downside = Math.round(50 + params.sharpeRatio * 22);
  }
  downside = Math.max(20, Math.min(97, downside));

  let composite = consistency * 0.55 + downside * 0.45;
  if (params.sharpeRatio !== null && params.sharpeRatio >= 1.1) composite += 6;
  if (params.alpha3Y !== null && params.alpha3Y < -2.5) composite -= 10;
  if (params.planType === 'Regular') composite -= 5;
  if (params.isDebt && params.alpha3Y !== null && params.alpha3Y >= 0) {
    composite = Math.max(composite, 78);
  }

  let grade: MfReportGrade = 'B';
  if (composite >= 82) grade = 'A+';
  else if (composite >= 70) grade = 'A';
  else if (composite >= 56) grade = 'B';
  else if (composite >= 42) grade = 'C';
  else grade = 'D';

  return {
    consistencyScore: consistency,
    downsideProtectionScore: downside,
    grade,
  };
}

export function buildNavChartSeries(
  fundPoints: Array<{ date: string; timestamp: number; nav: number }>,
  benchPoints: Array<{ date: string; timestamp: number; close: number }>
): MfNavPoint[] {
  if (fundPoints.length === 0) return [];
  const latestTs = fundPoints[fundPoints.length - 1].timestamp;
  const fiveYearsAgo = latestTs - 5 * 365.25 * 86400 * 1000;
  const filtered = fundPoints.filter((p) => p.timestamp >= fiveYearsAgo);

  // Sample down to <= 90 points for fast crisp Recharts rendering
  const step = Math.max(1, Math.floor(filtered.length / 85));
  const sampled: Array<{ date: string; timestamp: number; nav: number }> = [];
  for (let i = 0; i < filtered.length; i += step) {
    sampled.push(filtered[i]);
  }
  const last = filtered[filtered.length - 1];
  if (sampled[sampled.length - 1]?.date !== last.date) {
    sampled.push(last);
  }

  const baseFund = sampled[0].nav;
  const baseBench = findPointAtOrBefore(benchPoints, sampled[0].timestamp);

  return sampled.map((pt) => {
    const benchVal = baseBench ? findPointAtOrBefore(benchPoints, pt.timestamp) : null;
    return {
      date: pt.date,
      nav: Number(pt.nav.toFixed(2)),
      indexedFund: baseFund > 0 ? Number(((pt.nav / baseFund) * 100).toFixed(2)) : undefined,
      indexedBenchmark:
        baseBench && benchVal && baseBench > 0
          ? Number(((benchVal / baseBench) * 100).toFixed(2))
          : undefined,
    };
  });
}

export function estimatePortfolioXirr(
  funds: Array<{ investedValue: number; currentValue: number; purchaseDate: string }>
): number | null {
  const totalInv = funds.reduce((s, f) => s + f.investedValue, 0);
  const totalCur = funds.reduce((s, f) => s + f.currentValue, 0);
  if (totalInv <= 0 || totalCur <= 0) return null;

  const now = Date.now();
  let weightedDays = 0;
  for (const f of funds) {
    const ts = Date.parse(f.purchaseDate || '');
    const days = Number.isFinite(ts) ? Math.max(45, (now - ts) / 86400000) : 365;
    weightedDays += days * f.investedValue;
  }
  const avgYears = Math.max(0.25, weightedDays / totalInv / 365.25);
  const xirr = (Math.pow(totalCur / totalInv, 1 / avgYears) - 1) * 100;
  return Number(Math.max(-95, Math.min(250, xirr)).toFixed(2));
}
