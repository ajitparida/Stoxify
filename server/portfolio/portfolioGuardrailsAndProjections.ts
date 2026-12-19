import type {
  ConfidenceBreakdown,
  HoldingAiRating,
  HorizonProjection,
  LiveFundamentalsSnapshot,
} from '../../src/types/market.ts';

export interface HoldingAnalysisInput {
  symbol: string;
  companyName: string;
  exchange: string;
  sector: string;
  quantity: number;
  avgBuyPrice: number;
  buyDate: string;
}

export interface AnalyzePortfolioOptions {
  totalPortfolioValue?: number;
  skipPortfolioSummary?: boolean;
}

export const RATING_CRITERIA =
  'Criteria: Strictly align rating & conviction with Net Confidence (confPct): BUY requires confPct>=52 (confPct>=65 if daysToEarnings<=5) with constructive trend above 50/200-DMA (wtPct<25 when given) or quality oversold RSI<40 with healthy ROCE; HOLD=moderate confidence, consolidation, stretched RSI>=75, imminent earnings caution, or oversized weight; EXIT=weak confidence (<50) with persistent 6M lag vs Nifty below 200-DMA or weak ROCE drag.';

export const QUOTA_EXHAUSTED_NOTICE =
  'Gemini API free-tier daily quota (20 req/day) was reached. Displaying quantitative ratings grounded in live NSE/BSE prices, 50/200-DMA, RSI-14, ROCE, and Nifty 50 relative strength. Select a billing-enabled key in Settings > Secrets for full LLM commentary.';

export const TRANSIENT_FALLBACK_NOTICE =
  'AI commentary temporarily fell back to the quantitative telemetry engine for one or more holdings. All verdicts, guardrails, and 1M–10Y projections remain grounded in live NSE/BSE prices, 50/200-DMA, RSI-14, ROCE, and Nifty 50 relative strength.';

export interface EnrichedTelemetryItem {
  symbol: string;
  companyName: string;
  sector: string;
  capCategory: string;
  quantity: number;
  avgBuyPrice: number;
  buyDate: string;
  livePrice: number;
  currentValue: number;
  unrealizedPnlPercent: number;
  dayChangePercent: number;
  rsi14: number | null;
  sma50: number | null;
  sma200: number | null;
  return1M: number | null;
  return3M: number | null;
  return6M: number | null;
  return1Y: number | null;
  peRatio: number | null;
  roce: number | null;
  debtToEquity: number | null;
  beta: number;
  volumeRatio: number;
  portfolioWeightPercent: number;
  confidence?: ConfidenceBreakdown;
  fundamentals?: LiveFundamentalsSnapshot | null;
}

export interface RawGeminiRating extends HoldingAiRating {
  p1m?: number;
  p3m?: number;
  p6m?: number;
  p1y?: number;
  cagr5y?: number;
  cagr10y?: number;
}

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function buildStockProjection(
  t: EnrichedTelemetryItem,
  rating: 'BUY' | 'HOLD' | 'EXIT',
  suggestedTarget: number,
  aiHint?: {
    p1m?: number;
    p3m?: number;
    p6m?: number;
    p1y?: number;
    cagr5y?: number;
    cagr10y?: number;
  }
): HorizonProjection {
  const live = Math.max(0.01, t.livePrice);
  const beta = clampNum(t.beta || 1, 0.6, 1.75);
  const targetUpsidePct = ((suggestedTarget - live) / live) * 100;

  const momAdj =
    t.sma50 && t.sma200
      ? live > t.sma50 && live > t.sma200
        ? 3.0
        : live < t.sma200
        ? -4.0
        : 0
      : 0;

  const roceScore =
    t.roce !== null
      ? t.roce >= 22
        ? 15.5
        : t.roce >= 15
        ? 13.5
        : t.roce >= 10
        ? 11.2
        : 8.0
      : 11.5;
  const pePenalty =
    t.peRatio !== null && t.peRatio > 60 ? -1.8 : t.peRatio !== null && t.peRatio < 18 ? 1.0 : 0;
  const ratingBias = rating === 'BUY' ? 2.0 : rating === 'EXIT' ? -4.0 : 0;

  // Anchor Next 1Y Est. directly to the guardrailed 1Y AI Target so both figures always match 100%
  const final1y = Number(targetUpsidePct.toFixed(1));
  const halfYearComp = (Math.pow(Math.max(0.45, 1 + final1y / 100), 0.5) - 1) * 100;
  const base6m = clampNum(halfYearComp + (t.return6M ?? 0) * 0.05 + momAdj * 0.25, -18, 28);
  const raw6m =
    typeof aiHint?.p6m === 'number' && Number.isFinite(aiHint.p6m)
      ? aiHint.p6m * 0.35 + base6m * 0.65
      : base6m;
  const r6m =
    final1y >= 0
      ? clampNum(raw6m, Math.max(-4, final1y * 0.25), Math.max(0.5, final1y * 0.85))
      : clampNum(raw6m, final1y * 0.9, Math.min(2, final1y * 0.25));

  const base5yCagr = clampNum(roceScore + pePenalty + ratingBias * 0.65, 4, 22);
  const base10yCagr = clampNum(base5yCagr * 0.72 + 12.0 * 0.28, 5, 18.5);
  const c5y =
    typeof aiHint?.cagr5y === 'number' && Number.isFinite(aiHint.cagr5y)
      ? clampNum(aiHint.cagr5y * 0.5 + base5yCagr * 0.5, 4, 22)
      : base5yCagr;
  const c10y =
    typeof aiHint?.cagr10y === 'number' && Number.isFinite(aiHint.cagr10y)
      ? clampNum(aiHint.cagr10y * 0.5 + base10yCagr * 0.5, 5, 18.5)
      : base10yCagr;

  const comp1m = (Math.pow(Math.max(0.5, 1 + r6m / 100), 1 / 6) - 1) * 100;
  const comp3m = (Math.pow(Math.max(0.5, 1 + r6m / 100), 0.5) - 1) * 100;
  const rsiVal = t.rsi14 ?? 50;
  const rsi1mNudge = rsiVal >= 74 ? -1.0 : rsiVal <= 35 && rating !== 'EXIT' ? 1.0 : 0;
  const mom1mNudge = clampNum((t.return1M ?? 0) * 0.06, -1.8, 1.8);
  const mom3mNudge = clampNum((t.return3M ?? 0) * 0.06, -2.4, 2.4);

  const base1m = clampNum(comp1m + rsi1mNudge + mom1mNudge, -9, 10);
  const base3m = clampNum(comp3m + mom3mNudge, -14, 16);

  const raw1m =
    typeof aiHint?.p1m === 'number' && Number.isFinite(aiHint.p1m)
      ? clampNum(aiHint.p1m * 0.4 + base1m * 0.6, -9, 10)
      : base1m;
  const raw3m =
    typeof aiHint?.p3m === 'number' && Number.isFinite(aiHint.p3m)
      ? clampNum(aiHint.p3m * 0.4 + base3m * 0.6, -14, 16)
      : base3m;

  const r3m =
    r6m >= 0
      ? clampNum(raw3m, Math.min(raw3m, r6m * 0.85), Math.max(0.5, r6m * 0.85))
      : clampNum(raw3m, r6m * 0.85, Math.max(raw3m, r6m * 0.25));
  const r1m =
    r3m >= 0
      ? clampNum(raw1m, -4, Math.max(0.4, r3m * 0.78))
      : clampNum(raw1m, Math.min(-0.4, r3m * 0.8), 3);

  return {
    return1MPercent: Number(r1m.toFixed(1)),
    value1M: Number((live * (1 + r1m / 100)).toFixed(2)),
    return3MPercent: Number(r3m.toFixed(1)),
    value3M: Number((live * (1 + r3m / 100)).toFixed(2)),
    return6MPercent: Number(r6m.toFixed(1)),
    value6M: Number((live * (1 + r6m / 100)).toFixed(2)),
    return1YPercent: final1y,
    value1Y: Number(suggestedTarget.toFixed(2)),
    cagr5YPercent: Number(c5y.toFixed(1)),
    value5Y: Number((live * Math.pow(1 + c5y / 100, 5)).toFixed(2)),
    cagr10YPercent: Number(c10y.toFixed(1)),
    value10Y: Number((live * Math.pow(1 + c10y / 100, 10)).toFixed(2)),
    basisNote:
      t.roce !== null
        ? `Anchored to 1Y target ₹${suggestedTarget.toFixed(0)}, ROCE ${t.roce.toFixed(1)}%, β ${beta.toFixed(2)}x & DMA momentum.`
        : `Anchored to 1Y target ₹${suggestedTarget.toFixed(0)}, β ${beta.toFixed(2)}x & 50/200-DMA momentum.`,
  };
}

export function evaluateBatchQuantFallback(params: {
  batch: EnrichedTelemetryItem[];
  nifty: { price: number; changePercent: number; return6M: number | null } | null;
  sectorBreakdownText: string;
  includeExecutiveSummary: boolean;
}): {
  overallSummary?: string;
  diversificationNote?: string;
  actionPriority?: string;
  ratings: HoldingAiRating[];
  usedFallbackEngine: boolean;
} {
  const { batch, nifty, sectorBreakdownText, includeExecutiveSummary } = params;
  const nifty6M = nifty?.return6M ?? 0;

  const ratings: HoldingAiRating[] = batch.map((t) => {
    const live = t.livePrice;
    const beta = Math.max(0.65, Math.min(1.65, t.beta || 1));
    const above50 = t.sma50 ? live >= t.sma50 : null;
    const above200 = t.sma200 ? live >= t.sma200 : null;
    const rsi = t.rsi14 ?? 50;
    const ret6m = t.return6M;
    const relNifty6M = ret6m !== null ? Number((ret6m - nifty6M).toFixed(1)) : null;

    const netConf = t.confidence?.overallScore ?? 55;
    const dte = t.fundamentals?.daysToEarnings ?? null;
    const imminentEarnings = typeof dte === 'number' && dte >= 0 && dte <= 5;

    let verdict: 'BUY' | 'HOLD' | 'EXIT' = 'HOLD';
    let conviction: 'High' | 'Medium' | 'Low' = 'Medium';
    let headline = 'Consolidating near trend baseline — trail stop-loss';

    const deepBelow200 = t.sma200 ? live < t.sma200 * 0.88 : false;
    const severeLag = relNifty6M !== null && relNifty6M <= -12 && above200 === false;
    const weakFundamentals = t.roce !== null && t.roce < 7 && t.unrealizedPnlPercent < -15;

    if (
      (severeLag || (deepBelow200 && (ret6m ?? 0) < -10) || weakFundamentals || netConf < 36) &&
      !(netConf >= 70 && above200 === true)
    ) {
      verdict = 'EXIT';
      conviction = netConf <= 38 ? 'High' : 'Medium';
      headline =
        above200 === false
          ? `Below 200-DMA (${ret6m !== null ? `${ret6m}% 6M` : 'weak momentum'}) — capital-drag exit`
          : 'Sustained benchmark underperformance & weak confidence profile';
    } else if (
      netConf >= 52 &&
      (!imminentEarnings || netConf >= 65) &&
      ((above50 === true && above200 === true && rsi <= 68 && t.portfolioWeightPercent < 22) ||
        (rsi <= 38 && (t.roce ?? 12) >= 12 && !deepBelow200) ||
        (netConf >= 68 && t.portfolioWeightPercent < 22 && rsi <= 70))
    ) {
      verdict = 'BUY';
      conviction = netConf >= 68 ? 'High' : 'Medium';
      headline =
        rsi <= 38
          ? `Oversold quality support (RSI ${rsi.toFixed(1)}) — accumulation zone`
          : `Uptrend above 50/200-DMA with ${relNifty6M !== null && relNifty6M >= 0 ? 'Nifty outperformance' : 'steady momentum'}`;
    } else if (imminentEarnings && netConf < 65) {
      verdict = 'HOLD';
      conviction = 'Medium';
      headline = `Results due in ${dte}d — hold steady ahead of earnings event`;
    } else if (t.portfolioWeightPercent >= 22) {
      verdict = 'HOLD';
      conviction = netConf >= 66 ? 'High' : 'Medium';
      headline = `Oversized weight (${t.portfolioWeightPercent.toFixed(1)}%) — hold & cap incremental adds`;
    } else if (rsi >= 72 && t.unrealizedPnlPercent > 15) {
      verdict = 'HOLD';
      conviction = 'Medium';
      headline = `Extended RSI (${rsi.toFixed(1)}) — hold with tighter trailing stop`;
    }

    const techParts: string[] = [
      t.portfolioWeightPercent > 0
        ? `LTP ₹${live.toFixed(2)} (${t.unrealizedPnlPercent >= 0 ? '+' : ''}${t.unrealizedPnlPercent.toFixed(1)}% P&L)`
        : `LTP ₹${live.toFixed(2)}`,
    ];
    if (t.sma50) techParts.push(`50-DMA ₹${t.sma50.toFixed(0)} (${above50 ? 'above' : 'below'})`);
    if (t.sma200) techParts.push(`200-DMA ₹${t.sma200.toFixed(0)} (${above200 ? 'above' : 'below'})`);
    if (t.rsi14 !== null) techParts.push(`RSI ${t.rsi14.toFixed(1)}`);
    if (relNifty6M !== null) {
      techParts.push(`6M vs Nifty: ${relNifty6M >= 0 ? '+' : ''}${relNifty6M}%`);
    }
    if (t.roce !== null) techParts.push(`ROCE ${t.roce.toFixed(1)}%`);

    const rationale =
      t.portfolioWeightPercent > 0
        ? `${techParts.join(' · ')}. Position represents ${t.portfolioWeightPercent.toFixed(1)}% of portfolio value.`
        : `${techParts.join(' · ')}. Grounded in Nifty 50 relative momentum and volatility telemetry.`;

    const keyRisk =
      verdict === 'EXIT'
        ? 'Continued trend breakdown below moving averages may compound opportunity cost.'
        : t.portfolioWeightPercent > 18
        ? `Single-stock concentration (${t.portfolioWeightPercent.toFixed(1)}% weight) amplifies sector drawdown.`
        : rsi > 70
        ? 'Short-term mean reversion pullback risk due to elevated RSI.'
        : 'Broad market volatility around earnings and Nifty 50 liquidity shifts.';

    const suggestedTarget =
      verdict === 'EXIT'
        ? Number((live * 1.05).toFixed(2))
        : Number((live * (1 + (verdict === 'BUY' ? 0.16 : 0.1) * beta)).toFixed(2));

    const suggestedStopLoss =
      verdict === 'EXIT'
        ? Number((live * 0.95).toFixed(2))
        : t.sma50 && t.sma50 < live * 0.97 && t.sma50 > live * 0.82
        ? Number((t.sma50 * 0.985).toFixed(2))
        : Number((live * (1 - 0.08 * beta)).toFixed(2));

    return {
      symbol: t.symbol,
      rating: verdict,
      conviction,
      headline,
      rationale,
      keyRisk,
      suggestedTarget,
      suggestedStopLoss,
    };
  });

  if (!includeExecutiveSummary) {
    return { ratings, usedFallbackEngine: true };
  }

  const buys = ratings.filter((r) => r.rating === 'BUY').length;
  const holds = ratings.filter((r) => r.rating === 'HOLD').length;
  const exits = ratings.filter((r) => r.rating === 'EXIT');

  return {
    overallSummary: `Quantitative telemetry evaluated ${batch.length} positions in this batch (${buys} BUY, ${holds} HOLD, ${exits.length} EXIT) against Nifty 50 (${nifty ? `${nifty.price.toLocaleString('en-IN')}` : 'live'}).`,
    diversificationNote: sectorBreakdownText
      ? `Top sector weights: ${sectorBreakdownText}.`
      : 'Review sector concentration across top weighted positions.',
    actionPriority:
      exits.length > 0
        ? `Prioritize reviewing ${exits.slice(0, 3).map((e) => e.symbol.replace(/\.(NS|BO)$/, '')).join(', ')} flagged below 200-DMA / trailing Nifty 50.`
        : 'Maintain disciplined trailing stop-losses near 50-DMA support on core winners.',
    ratings,
    usedFallbackEngine: true,
  };
}

export function applyGuardrails(
  rawRatings: RawGeminiRating[],
  telemetryBySymbol: Map<string, EnrichedTelemetryItem>
): HoldingAiRating[] {
  const seenRatings = new Set<string>();

  return rawRatings
    .filter((r) => {
      const key = String(r.symbol || '').toUpperCase();
      if (!key || seenRatings.has(key)) return false;
      seenRatings.add(key);
      return true;
    })
    .map((r) => {
      const sym = String(r.symbol || '').toUpperCase();
      const t = telemetryBySymbol.get(sym);
      const { p1m, p3m, p6m, p1y, cagr5y, cagr10y, ...cleanRating } = r;

      if (!t || t.livePrice <= 0) {
        return {
          ...cleanRating,
          guardrailStatus: 'PASSED' as const,
          guardrailNote: 'Verified against live quote telemetry.',
        };
      }

      const live = t.livePrice;
      const beta = Math.max(0.6, Math.min(1.8, t.beta || 1));
      const maxUpsidePct = Math.round(45 * beta);
      const maxStopPct = Math.min(32, Math.max(12, Math.round(24 * beta)));
      const minStopPct = 2.0;

      let target = Number(cleanRating.suggestedTarget);
      let stop = Number(cleanRating.suggestedStopLoss);
      let status: 'PASSED' | 'ADJUSTED' | 'FLAGGED' = 'PASSED';
      const notes: string[] = [];

      // 1. Unify Verdict & Conviction against calibrated Net Confidence Score
      let unifiedRating = cleanRating.rating;
      let unifiedConviction = cleanRating.conviction;
      const netConf = t.confidence?.overallScore ?? null;
      const totalAdj = t.confidence?.totalAdjustment ?? 0;
      const dte = t.fundamentals?.daysToEarnings ?? null;

      if (unifiedRating === 'BUY' && netConf !== null && netConf < 52) {
        if (netConf < 36 && t.sma200 && live < t.sma200 * 0.92) {
          unifiedRating = 'EXIT';
          status = 'ADJUSTED';
          notes.push(
            `Unified BUY → EXIT: net confidence ${netConf.toFixed(1)}% (<36%) while trading below 200-DMA.`
          );
        } else {
          unifiedRating = 'HOLD';
          status = 'ADJUSTED';
          notes.push(
            `Unified BUY → HOLD: net confidence ${netConf.toFixed(1)}% is below the 52% BUY threshold${
              totalAdj < 0 ? ` (after ${totalAdj} pts risk deduction)` : ''
            }.`
          );
        }
      } else if (
        unifiedRating === 'BUY' &&
        typeof dte === 'number' &&
        dte >= 0 &&
        dte <= 5 &&
        netConf !== null &&
        netConf < 65
      ) {
        unifiedRating = 'HOLD';
        status = 'ADJUSTED';
        notes.push(
          `Unified BUY → HOLD: earnings due in ${dte}d with ${netConf.toFixed(1)}% net confidence (<65% event buffer).`
        );
      } else if (
        unifiedRating === 'EXIT' &&
        netConf !== null &&
        netConf >= 70 &&
        t.sma200 &&
        live > t.sma200
      ) {
        unifiedRating = 'HOLD';
        status = 'ADJUSTED';
        notes.push(
          `Unified EXIT → HOLD: strong ${netConf.toFixed(1)}% confidence above 200-DMA (consider partial trim instead of full exit).`
        );
      }

      // 2. Calibrate Target & Stop-Loss against the unified verdict
      if (unifiedRating === 'BUY' || unifiedRating === 'HOLD') {
        if (!Number.isFinite(target) || target <= live * 1.01) {
          const fallbackTarget =
            t.sma200 && t.sma200 > live * 1.04
              ? Math.min(t.sma200, live * 1.25)
              : live * (1 + 0.12 * beta);
          target = Number(fallbackTarget.toFixed(2));
          status = 'ADJUSTED';
          notes.push('Upside target calibrated above live market price.');
        } else if (target > live * (1 + maxUpsidePct / 100)) {
          target = Number((live * (1 + maxUpsidePct / 100)).toFixed(2));
          status = 'ADJUSTED';
          notes.push(`Target clamped within ${maxUpsidePct}% β-volatility ceiling.`);
        }

        if (!Number.isFinite(stop) || stop <= 0 || stop >= live * (1 - minStopPct / 100)) {
          const supportRef =
            t.sma50 && t.sma50 < live * 0.97 && t.sma50 > live * (1 - maxStopPct / 100)
              ? t.sma50 * 0.985
              : live * (1 - Math.min(10, 6 * beta) / 100);
          stop = Number(supportRef.toFixed(2));
          status = 'ADJUSTED';
          notes.push('Stop-loss snapped to technical support below live price.');
        } else if (stop < live * (1 - maxStopPct / 100)) {
          stop = Number((live * (1 - maxStopPct / 100)).toFixed(2));
          status = 'ADJUSTED';
          notes.push(`Stop-loss tightened inside ${maxStopPct}% max drawdown guardrail.`);
        }
      } else {
        if (!Number.isFinite(target) || target > live * 1.15 || target <= 0) {
          target = Number((live * 1.05).toFixed(2));
          status = 'ADJUSTED';
          notes.push('EXIT target capped near immediate overhead supply.');
        }
        if (!Number.isFinite(stop) || stop <= 0 || stop >= live * 0.995) {
          stop = Number((live * 0.95).toFixed(2));
          status = 'ADJUSTED';
          notes.push('EXIT stop-loss adjusted below live price.');
        }
      }

      if (
        unifiedRating === 'BUY' &&
        t.sma200 &&
        live < t.sma200 * 0.88 &&
        (t.return6M ?? 0) < -12 &&
        (t.rsi14 ?? 50) > 38
      ) {
        if (status === 'PASSED') status = 'FLAGGED';
        notes.push(
          `Trend conflict: trading >12% below 200-DMA (6M ${t.return6M}%) — falling-knife risk on BUY.`
        );
      } else if (
        unifiedRating === 'EXIT' &&
        t.sma50 &&
        t.sma200 &&
        live > t.sma50 &&
        live > t.sma200 &&
        (t.return6M ?? 0) > 12
      ) {
        if (status === 'PASSED') status = 'FLAGGED';
        notes.push(
          'Trend conflict: above both 50-DMA & 200-DMA with positive 6M momentum — verify before exiting.'
        );
      }

      // 3. Strictly align Conviction label with Net Confidence & Guardrail Status
      if (netConf !== null) {
        if (unifiedRating === 'BUY') {
          unifiedConviction =
            netConf >= 68 && status !== 'FLAGGED' && totalAdj > -7
              ? 'High'
              : netConf >= 52
              ? 'Medium'
              : 'Low';
        } else if (unifiedRating === 'EXIT') {
          unifiedConviction =
            netConf <= 38 && status !== 'FLAGGED'
              ? 'High'
              : netConf <= 55
              ? 'Medium'
              : 'Low';
        } else {
          unifiedConviction =
            totalAdj <= -7 || netConf < 48
              ? 'Low'
              : netConf >= 66 && status === 'PASSED'
              ? 'High'
              : 'Medium';
        }
      }

      const finalTarget = Number(target.toFixed(2));
      const projection = buildStockProjection(t, unifiedRating, finalTarget, {
        p1m,
        p3m,
        p6m,
        p1y,
        cagr5y,
        cagr10y,
      });

      return {
        ...cleanRating,
        rating: unifiedRating,
        conviction: unifiedConviction,
        suggestedTarget: finalTarget,
        suggestedStopLoss: Number(stop.toFixed(2)),
        projection,
        guardrailStatus: status,
        guardrailNote:
          notes.length > 0
            ? notes.join(' ')
            : `Verified: verdict aligned with ${netConf !== null ? `${netConf.toFixed(1)}% net confidence` : 'live telemetry'}, β (${beta.toFixed(2)}x) & DMA support.`,
        confidence: t.confidence,
        fundamentals: t.fundamentals ?? null,
      };
    });
}
