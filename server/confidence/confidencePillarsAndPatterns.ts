import type {
  ConfidenceAdjustment,
  ConfidenceBreakdown,
  PatternId,
} from '../../src/types/market.ts';

export const CONFIDENCE_ALGORITHM_VERSION = 'CONF_4P_V2.1';

const WEIGHTS = {
  trendStructure: 0.3,
  relativeStrength: 0.25,
  momentumQuality: 0.2,
  fundamentalHealth: 0.25,
} as const;

export const PATTERN_METADATA: Record<
  PatternId,
  { title: string; subtitle: string; ruleSummary: string }
> = {
  high_confidence: {
    title: 'High confidence',
    subtitle: 'Stocks lining up across trend, Nifty relative strength, momentum, and fundamentals.',
    ruleSummary: 'Confidence ≥ 65% with bullish trend structure & positive benchmark alignment',
  },
  fresh_upward_move: {
    title: 'Fresh upward move',
    subtitle: 'Recent upward breakouts regaining 50-DMA with fresh momentum and volume expansion.',
    ruleSummary: 'Above 50-DMA with +3.5% 1M acceleration and constructive volume or RSI 54–72',
  },
  steady_upward_trend: {
    title: 'Steady upward trend',
    subtitle: 'Stocks staying strong across multiple periods rather than relying on one sudden jump.',
    ruleSummary: 'Price > 50-DMA > 200-DMA (Golden alignment), 6M gain ≥ 6%, non-parabolic RSI ≤ 72',
  },
  strong_on_dip: {
    title: 'Strong stocks on a dip',
    subtitle: 'Stronger-confidence uptrends pulling back closer to moving-average support.',
    ruleSummary: 'Long-term uptrend above 200-DMA with mild short-term pullback near 50-DMA support',
  },
  momentum_reset: {
    title: 'Healthy momentum reset',
    subtitle: 'Taking a short breather after strength while the broader price structure stays intact.',
    ruleSummary: 'Price holding above 200-DMA while RSI-14 cools cleanly into the 40–58 reset zone',
  },
  higher_fundamental: {
    title: 'Higher fundamental confidence',
    subtitle: 'Backed by stronger ROE/ROCE, revenue & earnings growth, and disciplined leverage.',
    ruleSummary: 'Fundamental Health pillar ≥ 76% from live Yahoo Finance ratios & balance-sheet checks',
  },
};

export const PATTERN_ORDER: PatternId[] = [
  'high_confidence',
  'fresh_upward_move',
  'steady_upward_trend',
  'strong_on_dip',
  'momentum_reset',
  'higher_fundamental',
];

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function round1(v: number): number {
  return Number(v.toFixed(1));
}

export function round2(v: number): number {
  return Number(v.toFixed(2));
}

export interface ConfidenceInput {
  price: number;
  sma50: number | null;
  sma200: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  rsi14: number | null;
  volumeRatio: number;
  dayChangePercent?: number;
  return1M: number | null;
  return3M?: number | null;
  return6M: number | null;
  niftyReturn1M?: number | null;
  niftyReturn3M?: number | null;
  niftyReturn6M?: number | null;
  sector?: string;
  applyRiskDeductions?: boolean;
  nextEarningsDate?: string | null;
  daysToEarnings?: number | null;
  earningsRiskFlag?: boolean;
  fundamentalsSource?: 'live_yahoo' | 'catalog_fallback' | null;
  fundamentalDataDate?: string | null;
  fundamentals?: {
    trailingPE?: number | null;
    forwardPE?: number | null;
    roePct?: number | null;
    roceProxyPct?: number | null;
    revenueGrowthPct?: number | null;
    earningsGrowthPct?: number | null;
    operatingMarginPct?: number | null;
    fcfMarginPct?: number | null;
    debtToEquity?: number | null;
  } | null;
}

export function classifyStockPatterns(p: {
  price: number;
  sma50: number | null;
  sma200: number | null;
  rsi14: number | null;
  volumeRatio: number;
  return1M: number | null;
  return6M: number | null;
  overallScore: number;
  trendScore: number;
  rsScore: number;
  fundScore: number;
}): PatternId[] {
  const matched: PatternId[] = [];
  const above50 = Boolean(p.sma50 && p.price >= p.sma50);
  const above200 = Boolean(p.sma200 && p.price >= p.sma200);
  const golden = Boolean(p.sma50 && p.sma200 && p.sma50 > p.sma200);
  const dist50Pct = p.sma50 && p.sma50 > 0 ? ((p.price - p.sma50) / p.sma50) * 100 : null;
  const rsi = p.rsi14 ?? 50;

  if (p.overallScore >= 65 && p.trendScore >= 58 && p.rsScore >= 52) {
    matched.push('high_confidence');
  }

  if (
    above50 &&
    (p.return1M ?? 0) >= 3.5 &&
    ((p.volumeRatio >= 1.1 && rsi <= 76) || (rsi >= 54 && rsi <= 72))
  ) {
    matched.push('fresh_upward_move');
  }

  if (above50 && above200 && golden && (p.return6M ?? 0) >= 6 && rsi <= 72) {
    matched.push('steady_upward_trend');
  }

  if (
    (above200 || p.overallScore >= 58) &&
    (p.return6M ?? 0) >= 3 &&
    ((p.return1M !== null && p.return1M <= 1.5 && p.return1M >= -11) ||
      (dist50Pct !== null && dist50Pct >= -5.5 && dist50Pct <= 2.5))
  ) {
    matched.push('strong_on_dip');
  }

  if (above200 && rsi >= 40 && rsi <= 58 && p.trendScore >= 54) {
    matched.push('momentum_reset');
  }

  if (p.fundScore >= 76) {
    matched.push('higher_fundamental');
  }

  return matched;
}

export function computeConfidenceBreakdown(input: ConfidenceInput): ConfidenceBreakdown {
  const { price, sma50, sma200, rsi14, volumeRatio } = input;
  const safePrice = Math.max(0.01, price);

  // 1. Trend Structure (30%)
  let trendScore = 50;
  const trendNotes: string[] = [];

  if (sma200 && sma200 > 0) {
    const diff200 = ((safePrice - sma200) / sma200) * 100;
    if (diff200 >= 0) {
      trendScore += clamp(12 + diff200 * 0.75, 12, 24);
      trendNotes.push(`+${diff200.toFixed(1)}% vs 200-DMA`);
    } else {
      trendScore -= clamp(12 + Math.abs(diff200) * 0.9, 12, 32);
      trendNotes.push(`${diff200.toFixed(1)}% vs 200-DMA`);
    }
  }

  if (sma50 && sma50 > 0) {
    const diff50 = ((safePrice - sma50) / sma50) * 100;
    if (diff50 >= 0) {
      trendScore += clamp(8 + diff50 * 0.6, 8, 16);
      trendNotes.push('above 50-DMA');
    } else {
      trendScore -= clamp(6 + Math.abs(diff50) * 0.75, 6, 18);
      trendNotes.push('below 50-DMA');
    }
  }

  if (sma50 && sma200 && sma50 > 0 && sma200 > 0) {
    if (sma50 > sma200) {
      trendScore += 10;
      trendNotes.push('Golden alignment');
    } else {
      trendScore -= 8;
    }
  }

  if (
    input.fiftyTwoWeekHigh &&
    input.fiftyTwoWeekLow &&
    input.fiftyTwoWeekHigh > input.fiftyTwoWeekLow
  ) {
    const pos52w =
      (safePrice - input.fiftyTwoWeekLow) / (input.fiftyTwoWeekHigh - input.fiftyTwoWeekLow);
    trendScore += (pos52w - 0.5) * 14;
  }

  trendScore = round1(clamp(trendScore, 5, 98));

  // 2. Relative Strength vs Nifty 50 (25%)
  const alpha1M =
    input.return1M !== null && input.niftyReturn1M !== null && input.niftyReturn1M !== undefined
      ? input.return1M - input.niftyReturn1M
      : input.return1M;
  const alpha3M =
    input.return3M !== null &&
    input.return3M !== undefined &&
    input.niftyReturn3M !== null &&
    input.niftyReturn3M !== undefined
      ? input.return3M - input.niftyReturn3M
      : input.return3M ?? null;
  const alpha6M =
    input.return6M !== null && input.niftyReturn6M !== null && input.niftyReturn6M !== undefined
      ? input.return6M - input.niftyReturn6M
      : input.return6M;

  let blendedAlpha = 0;
  let alphaWeightSum = 0;
  if (alpha1M !== null && alpha1M !== undefined) {
    blendedAlpha += alpha1M * 0.35;
    alphaWeightSum += 0.35;
  }
  if (alpha3M !== null && alpha3M !== undefined) {
    blendedAlpha += alpha3M * 0.35;
    alphaWeightSum += 0.35;
  }
  if (alpha6M !== null && alpha6M !== undefined) {
    blendedAlpha += alpha6M * 0.55 * 0.3;
    alphaWeightSum += 0.3;
  }

  const normalizedAlpha = alphaWeightSum > 0 ? blendedAlpha / alphaWeightSum : 0;
  const rsScore = round1(clamp(52 + normalizedAlpha * 2.1, 8, 97));
  const rsParts: string[] = [];
  if (alpha1M !== null && alpha1M !== undefined) {
    rsParts.push(`1M α ${alpha1M >= 0 ? '+' : ''}${alpha1M.toFixed(1)}%`);
  }
  if (alpha6M !== null && alpha6M !== undefined) {
    rsParts.push(`6M α ${alpha6M >= 0 ? '+' : ''}${alpha6M.toFixed(1)}%`);
  }

  // 3. Momentum Quality (20%)
  let momentumScore = 55;
  const momNotes: string[] = [];

  if (rsi14 !== null) {
    if (rsi14 >= 52 && rsi14 <= 68) {
      momentumScore = 84 + (1 - Math.abs(rsi14 - 60) / 8) * 10;
      momNotes.push(`RSI ${rsi14.toFixed(1)} sweet spot`);
    } else if (rsi14 >= 42 && rsi14 < 52) {
      momentumScore = 70 + ((rsi14 - 42) / 10) * 12;
      momNotes.push(`RSI ${rsi14.toFixed(1)} reset zone`);
    } else if (rsi14 > 68 && rsi14 <= 76) {
      momentumScore = 74 - ((rsi14 - 68) / 8) * 14;
      momNotes.push(`RSI ${rsi14.toFixed(1)} firm`);
    } else if (rsi14 > 76) {
      momentumScore = clamp(56 - (rsi14 - 76) * 1.6, 30, 56);
      momNotes.push(`RSI ${rsi14.toFixed(1)} stretched`);
    } else if (rsi14 >= 32 && rsi14 < 42) {
      const aboveLongTrend = Boolean(sma200 && safePrice > sma200);
      momentumScore = aboveLongTrend ? 62 : 44;
      momNotes.push(`RSI ${rsi14.toFixed(1)} cooling`);
    } else {
      const aboveLongTrend = Boolean(sma200 && safePrice > sma200);
      momentumScore = aboveLongTrend ? 52 : 30;
      momNotes.push(`RSI ${rsi14.toFixed(1)} oversold`);
    }
  }

  if (volumeRatio >= 1.25 && (input.dayChangePercent ?? 0) >= 0) {
    momentumScore += clamp((volumeRatio - 1) * 7, 3, 10);
    momNotes.push(`${volumeRatio.toFixed(2)}x vol`);
  } else if (volumeRatio >= 1.5 && (input.dayChangePercent ?? 0) < -1.2) {
    momentumScore -= 8;
    momNotes.push(`${volumeRatio.toFixed(2)}x distribution`);
  }

  momentumScore = round1(clamp(momentumScore, 10, 96));

  // 4. Fundamental Health (25%)
  const f = input.fundamentals;
  const isFinancialSector = /bank|financ|insur|nbfc/i.test(input.sector || '');
  let fundScore = 54;
  const fundNotes: string[] = [];

  const returnQuality = f?.roePct ?? f?.roceProxyPct ?? null;
  if (returnQuality !== null) {
    if (returnQuality >= 24) {
      fundScore += 20;
      fundNotes.push(`ROE/ROCE ${returnQuality.toFixed(1)}%`);
    } else if (returnQuality >= 15) {
      fundScore += 13;
      fundNotes.push(`ROE/ROCE ${returnQuality.toFixed(1)}%`);
    } else if (returnQuality >= 10) {
      fundScore += 5;
      fundNotes.push(`ROE/ROCE ${returnQuality.toFixed(1)}%`);
    } else if (returnQuality < 6) {
      fundScore -= 14;
      fundNotes.push(`Low return ${returnQuality.toFixed(1)}%`);
    }
  }

  const revGr = f?.revenueGrowthPct ?? null;
  if (revGr !== null) {
    if (revGr >= 18) {
      fundScore += 12;
      fundNotes.push(`Rev +${revGr.toFixed(1)}%`);
    } else if (revGr >= 8) {
      fundScore += 7;
      fundNotes.push(`Rev +${revGr.toFixed(1)}%`);
    } else if (revGr < 0) {
      fundScore -= 10;
      fundNotes.push(`Rev ${revGr.toFixed(1)}%`);
    }
  }

  const earnGr = f?.earningsGrowthPct ?? null;
  if (earnGr !== null) {
    if (earnGr >= 20) {
      fundScore += 10;
      fundNotes.push(`EPS +${earnGr.toFixed(1)}%`);
    } else if (earnGr >= 8) {
      fundScore += 5;
    } else if (earnGr < -10) {
      fundScore -= 10;
    }
  }

  const pe = f?.forwardPE ?? f?.trailingPE ?? null;
  if (pe !== null && pe > 0) {
    if (pe <= 24) {
      fundScore += 8;
      fundNotes.push(`P/E ${pe.toFixed(1)}x`);
    } else if (pe <= 42) {
      fundScore += 3;
      fundNotes.push(`P/E ${pe.toFixed(1)}x`);
    } else if (pe > 75) {
      fundScore -= 10;
      fundNotes.push(`Rich P/E ${pe.toFixed(0)}x`);
    } else if (pe > 55) {
      fundScore -= 4;
    }
  }

  const de = f?.debtToEquity ?? null;
  if (!isFinancialSector && de !== null) {
    if (de <= 0.35) {
      fundScore += 7;
      fundNotes.push(`D/E ${de.toFixed(2)}x`);
    } else if (de <= 0.85) {
      fundScore += 2;
    } else if (de > 1.8) {
      fundScore -= 12;
      fundNotes.push(`High D/E ${de.toFixed(2)}x`);
    } else if (de > 1.2) {
      fundScore -= 5;
    }
  }

  const opMargin = f?.operatingMarginPct ?? null;
  if (!isFinancialSector && opMargin !== null) {
    if (opMargin >= 20) {
      fundScore += 4;
      fundNotes.push(`OpM ${opMargin.toFixed(0)}%`);
    } else if (opMargin >= 12) {
      fundScore += 2;
    } else if (opMargin < 5) {
      fundScore -= 5;
      fundNotes.push(`Thin OpM ${opMargin.toFixed(1)}%`);
    }
  }

  const fcfMargin = f?.fcfMarginPct ?? null;
  if (!isFinancialSector && fcfMargin !== null) {
    if (fcfMargin >= 10) {
      fundScore += 4;
      fundNotes.push(`FCF ${fcfMargin.toFixed(0)}%`);
    } else if (fcfMargin < -5) {
      fundScore -= 6;
      fundNotes.push(`Neg FCF ${fcfMargin.toFixed(0)}%`);
    }
  }

  fundScore = round1(clamp(fundScore, 15, 97));

  const trendPts = round2(trendScore * WEIGHTS.trendStructure);
  const rsPts = round2(rsScore * WEIGHTS.relativeStrength);
  const momPts = round2(momentumScore * WEIGHTS.momentumQuality);
  const fundPts = round2(fundScore * WEIGHTS.fundamentalHealth);

  const baseScore = round2(clamp(trendPts + rsPts + momPts + fundPts, 5, 97));
  const adjustments: ConfidenceAdjustment[] = [];

  if (input.applyRiskDeductions !== false) {
    const dte = input.daysToEarnings;
    if (typeof dte === 'number' && Number.isFinite(dte) && dte >= 0 && dte <= 14) {
      const dateSuffix = input.nextEarningsDate ? ` (${input.nextEarningsDate})` : '';
      if (dte <= 5) {
        adjustments.push({
          code: 'EARNINGS_IMMINENT',
          label: `Earnings in ${dte}d`,
          delta: -6,
          reason: `Quarterly results due in ${dte} ${dte === 1 ? 'day' : 'days'}${dateSuffix} — elevated binary gap risk.`,
        });
      } else {
        adjustments.push({
          code: 'EARNINGS_UPCOMING',
          label: `Earnings in ${dte}d`,
          delta: -4,
          reason: `Quarterly results due in ${dte} days${dateSuffix} — near-term event volatility.`,
        });
      }
    }

    if (input.fundamentalsSource === 'catalog_fallback') {
      adjustments.push({
        code: 'FUNDAMENTALS_FALLBACK',
        label: 'Baseline fundamentals',
        delta: -5,
        reason: 'Live Yahoo Finance ratios unavailable; scored using catalog baseline.',
      });
    } else if (input.fundamentalsSource === 'live_yahoo') {
      const missingFields: string[] = [];
      if (f?.roePct === null || f?.roePct === undefined) missingFields.push('ROE');
      if (f?.revenueGrowthPct === null || f?.revenueGrowthPct === undefined) {
        missingFields.push('Rev Growth');
      }
      if (f?.earningsGrowthPct === null || f?.earningsGrowthPct === undefined) {
        missingFields.push('EPS Growth');
      }
      if (missingFields.length >= 2) {
        adjustments.push({
          code: 'FUNDAMENTALS_PARTIAL',
          label: 'Incomplete live ratios',
          delta: -3,
          reason: `Live Yahoo feed missing ${missingFields.join(' & ')}.`,
        });
      }
    }
  }

  const totalAdjustment = round2(adjustments.reduce((sum, item) => sum + item.delta, 0));
  const overallScore = round2(clamp(baseScore + totalAdjustment, 5, 97));
  const tier: ConfidenceBreakdown['tier'] =
    overallScore >= 66 ? 'Strong' : overallScore >= 50 ? 'Moderate' : 'Caution';

  const matchedPatterns = classifyStockPatterns({
    price: safePrice,
    sma50,
    sma200,
    rsi14,
    volumeRatio,
    return1M: input.return1M,
    return6M: input.return6M,
    overallScore,
    trendScore,
    rsScore,
    fundScore,
  });

  // Track input completeness so UI surfaces missing technical/fundamental inputs transparently
  const requiredChecks: boolean[] = [
    sma50 !== null && sma50 > 0,
    sma200 !== null && sma200 > 0,
    rsi14 !== null,
    input.return1M !== null,
    input.return6M !== null,
    input.niftyReturn6M !== null && input.niftyReturn6M !== undefined,
  ];
  if (f !== undefined && f !== null) {
    requiredChecks.push(
      returnQuality !== null,
      pe !== null && pe > 0,
      revGr !== null,
      earnGr !== null
    );
    if (!isFinancialSector) {
      requiredChecks.push(de !== null, opMargin !== null);
    }
  }
  const inputsTotal = requiredChecks.length;
  const inputsAvailable = requiredChecks.filter(Boolean).length;
  const dataCompletenessPct =
    inputsTotal > 0 ? Math.round((inputsAvailable / inputsTotal) * 100) : 100;

  return {
    algorithmVersion: CONFIDENCE_ALGORITHM_VERSION,
    baseScore,
    adjustments,
    totalAdjustment,
    overallScore,
    tier,
    dataCompletenessPct,
    inputsAvailable,
    inputsTotal,
    fundamentalDataDate: input.fundamentalDataDate ?? null,
    pillars: {
      trendStructure: {
        score: trendScore,
        weight: WEIGHTS.trendStructure,
        weightedPoints: trendPts,
        summary: trendNotes.length > 0 ? trendNotes.slice(0, 2).join(' · ') : 'Moving-average baseline',
      },
      relativeStrength: {
        score: rsScore,
        weight: WEIGHTS.relativeStrength,
        weightedPoints: rsPts,
        summary: rsParts.length > 0 ? rsParts.join(' · ') : 'Tracked vs Nifty 50',
      },
      momentumQuality: {
        score: momentumScore,
        weight: WEIGHTS.momentumQuality,
        weightedPoints: momPts,
        summary: momNotes.length > 0 ? momNotes.slice(0, 2).join(' · ') : 'Neutral momentum',
      },
      fundamentalHealth: {
        score: fundScore,
        weight: WEIGHTS.fundamentalHealth,
        weightedPoints: fundPts,
        summary:
          fundNotes.length > 0 ? fundNotes.slice(0, 2).join(' · ') : 'Baseline sector valuation',
      },
    },
    matchedPatterns,
    primaryPattern: matchedPatterns[0] ?? null,
    computedAt: new Date().toISOString(),
  };
}
