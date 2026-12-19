import { Type } from '@google/genai';
import { createGeminiClient, GEMINI_MODEL_CASCADE } from '../lib/gemini.ts';
import { getQuotes, getScreenerUniverse } from '../marketService.ts';
import type { HoldingAnalysisInput } from '../portfolioAnalyzer.ts';
import type {
  CapitalRotationPair,
  CapitalRotationResponse,
  Exchange,
  MarketQuote,
  RotationActionType,
  RotationReplacementPick,
} from '../../src/types/market.ts';

const ROTATION_QUOTA_NOTICE =
  'Gemini API free-tier daily quota was reached. Showing quantitative Smart Capital Rotation pairings grounded in live NSE/BSE valuation, ROCE, 50/200-DMA, and RSI-14 telemetry.';

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|RESOURCE_EXHAUSTED|quota|rate[-_\s]?limit/i.test(msg);
}

function scoreUndervaluedCandidate(
  q: MarketQuote,
  sectorWeights: Map<string, number>
): { score: number; diversificationBonus: boolean; defaultThesis: string } {
  let score = 38;

  // 1. Capital Efficiency (ROCE)
  if (q.sector === 'Banking') {
    // Banking uses P/E & price/book proxy instead of industrial ROCE
    if (q.peRatio !== null && q.peRatio <= 16) score += 20;
    else if (q.peRatio !== null && q.peRatio <= 22) score += 14;
  } else if (q.roce !== null) {
    if (q.roce >= 28) score += 24;
    else if (q.roce >= 20) score += 18;
    else if (q.roce >= 14) score += 11;
    else if (q.roce < 8) score -= 18;
  }

  // 2. Valuation Margin of Safety (P/E)
  if (q.peRatio !== null) {
    if (q.peRatio > 0 && q.peRatio <= 18) score += 22;
    else if (q.peRatio <= 28) score += 15;
    else if (q.peRatio <= 38) score += 7;
    else if (q.peRatio > 60) score -= 14;
  } else {
    score -= 10;
  }

  // 3. Balance Sheet Strength
  if (q.debtToEquity !== null) {
    if (q.debtToEquity <= 0.3) score += 10;
    else if (q.debtToEquity <= 0.7) score += 5;
    else if (q.debtToEquity > 1.5) score -= 8;
  }

  // 4. Constructive Entry Zone (non-overbought value + trend support)
  const rsi = q.rsi14 ?? 50;
  if (rsi >= 34 && rsi <= 56) score += 16;
  else if (rsi < 34 && (q.roce ?? 12) >= 12) score += 14;
  else if (rsi >= 72) score -= 14;

  if (q.sma200 && q.price >= q.sma200) score += 6;
  if (q.sma50 && q.price >= q.sma50 * 0.96 && q.price <= q.sma50 * 1.08) score += 5;

  const sectorWt = sectorWeights.get(q.sector) ?? 0;
  const diversificationBonus = sectorWt < 10;
  if (diversificationBonus) {
    score += 10;
  }

  const finalScore = Math.round(clampNum(score, 15, 98));

  const reasons: string[] = [];
  if (q.roce !== null && q.roce >= 18) reasons.push(`${q.roce.toFixed(1)}% ROCE`);
  if (q.peRatio !== null && q.peRatio <= 30) reasons.push(`fair ${q.peRatio.toFixed(1)}x P/E`);
  if (rsi < 45) reasons.push(`accumulation RSI (${rsi.toFixed(1)})`);
  else if (q.sma50 && q.price >= q.sma50) reasons.push('holding 50-DMA support');
  if (diversificationBonus) reasons.push(`adds ${q.sector} diversification`);

  const defaultThesis =
    reasons.length > 0
      ? `Attractive risk-reward backed by ${reasons.join(', ')}.`
      : `Balanced valuation and steady momentum in ${q.sector}.`;

  return { score: finalScore, diversificationBonus, defaultThesis };
}

function buildReplacementPick(
  q: MarketQuote,
  scored: { score: number; diversificationBonus: boolean; defaultThesis: string }
): RotationReplacementPick {
  const beta = clampNum(q.beta || 1, 0.65, 1.65);
  const live = Number(q.price.toFixed(2));
  const suggestedTarget = Number((live * (1 + 0.17 * beta)).toFixed(2));
  const supportStop =
    q.sma50 && q.sma50 < live * 0.96 && q.sma50 > live * 0.84
      ? Number((q.sma50 * 0.985).toFixed(2))
      : Number((live * (1 - 0.08 * beta)).toFixed(2));

  return {
    symbol: q.symbol,
    ticker: q.ticker,
    companyName: q.shortName,
    exchange: (q.exchange === 'BSE' ? 'BSE' : 'NSE') as Exchange,
    sector: q.sector,
    capCategory: q.capCategory,
    livePrice: live,
    roce: q.roce,
    peRatio: q.peRatio,
    debtToEquity: q.debtToEquity,
    rsi14: q.rsi14,
    return6M: q.return6M,
    return1Y: q.return1Y,
    undervaluedScore: scored.score,
    sectorDiversificationBonus: scored.diversificationBonus,
    rotationThesis: scored.defaultThesis,
    suggestedTarget,
    suggestedStopLoss: supportStop,
  };
}

async function polishRotationPairsWithGemini(
  pairs: CapitalRotationPair[]
): Promise<{ analysisSource: 'gemini' | 'fallback_engine'; quotaNotice?: string }> {
  let analysisSource: 'gemini' | 'fallback_engine' = 'fallback_engine';
  let quotaNotice: string | undefined;

  if (pairs.length === 0 || !process.env.GEMINI_API_KEY) {
    return { analysisSource, quotaNotice };
  }

  try {
    const ai = createGeminiClient();

    const compactPairs = pairs.slice(0, 12).map((p) => ({
      src: p.sourceSymbol,
      act: p.actionType,
      pnlPct: p.unrealizedPnlPercent,
      trimPct: p.suggestedTrimPercent,
      freedInr: p.estimatedFreedCapital,
      srcSec: p.sourceSector,
      picks: p.candidates.map((c) => ({
        sym: c.symbol,
        sec: c.sector,
        roce: c.roce,
        pe: c.peRatio,
        rsi: c.rsi14,
        r6m: c.return6M,
      })),
    }));

    const prompt = `Write crisp 1-sentence institutional Smart Capital Rotation rationales for these Indian NSE pairs (source profit-book/exit -> undervalued replacement picks). Keep triggerReason focused on why locking gains/exiting protects capital and rotationThesis focused on why each replacement captures better risk-reward.
Pairs: ${JSON.stringify(compactPairs)}`;

    const schema = {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sourceSymbol: { type: Type.STRING },
              triggerReason: { type: Type.STRING },
              pickTheses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    symbol: { type: Type.STRING },
                    rotationThesis: { type: Type.STRING },
                  },
                  required: ['symbol', 'rotationThesis'],
                },
              },
            },
            required: ['sourceSymbol', 'triggerReason', 'pickTheses'],
          },
        },
      },
      required: ['items'],
    };

    let lastErr: unknown;
    for (const candidate of GEMINI_MODEL_CASCADE) {
      try {
        const response = await ai.models.generateContent({
          model: candidate.model,
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
            systemInstruction:
              'You are an institutional Indian equity portfolio strategist. Ground every sentence strictly in the provided telemetry numbers.',
            responseMimeType: 'application/json',
            responseSchema: schema,
          },
        });

        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          items?: Array<{
            sourceSymbol?: string;
            triggerReason?: string;
            pickTheses?: Array<{ symbol?: string; rotationThesis?: string }>;
          }>;
        };

        if (Array.isArray(parsed.items) && parsed.items.length > 0) {
          const aiBySource = new Map(
            parsed.items
              .filter((i) => i.sourceSymbol)
              .map((i) => [i.sourceSymbol!.toUpperCase(), i])
          );
          for (const p of pairs) {
            const match = aiBySource.get(p.sourceSymbol.toUpperCase());
            if (!match) continue;
            if (match.triggerReason) p.triggerReason = match.triggerReason;
            if (Array.isArray(match.pickTheses)) {
              const thesisBySym = new Map(
                match.pickTheses
                  .filter((pt) => pt.symbol && pt.rotationThesis)
                  .map((pt) => [pt.symbol!.toUpperCase(), pt.rotationThesis!])
              );
              p.candidates = p.candidates.map((c) => ({
                ...c,
                rotationThesis: thesisBySym.get(c.symbol.toUpperCase()) ?? c.rotationThesis,
              }));
            }
          }
          analysisSource = 'gemini';
          break;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    if (analysisSource !== 'gemini' && lastErr) {
      quotaNotice = isQuotaError(lastErr)
        ? ROTATION_QUOTA_NOTICE
        : 'Live AI narrative unavailable; displaying deterministic quantitative Smart Capital Rotation pairings.';
    }
  } catch {
    quotaNotice = ROTATION_QUOTA_NOTICE;
  }

  return { analysisSource, quotaNotice };
}

export async function generateCapitalRotation(
  holdings: HoldingAnalysisInput[]
): Promise<CapitalRotationResponse> {
  if (holdings.length === 0) {
    throw new Error('Add at least one equity holding to scan Smart Capital Rotation opportunities.');
  }

  // Consolidate multi-lot holdings by symbol
  const consolidated = new Map<string, HoldingAnalysisInput>();
  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    const existing = consolidated.get(sym);
    if (!existing) {
      consolidated.set(sym, { ...h, symbol: sym });
    } else {
      const totalQty = existing.quantity + h.quantity;
      const totalCost = existing.quantity * existing.avgBuyPrice + h.quantity * h.avgBuyPrice;
      consolidated.set(sym, {
        ...existing,
        quantity: Number(totalQty.toFixed(4)),
        avgBuyPrice: totalQty > 0 ? Number((totalCost / totalQty).toFixed(2)) : existing.avgBuyPrice,
        buyDate: existing.buyDate <= h.buyDate ? existing.buyDate : h.buyDate,
      });
    }
  }
  const uniqueHoldings = Array.from(consolidated.values());

  const [holdingQuotes, universeQuotes] = await Promise.all([
    getQuotes(Array.from(new Set(['^NSEI', ...uniqueHoldings.map((h) => h.symbol)]))),
    getScreenerUniverse(),
  ]);

  const nifty = holdingQuotes['^NSEI'] ?? null;
  const nifty6M = nifty?.return6M ?? 0;

  let totalPortfolioValue = 0;
  const enrichedHoldings = uniqueHoldings.map((h) => {
    const q = holdingQuotes[h.symbol] ?? null;
    const livePrice = q?.price && q.price > 0 ? q.price : h.avgBuyPrice;
    const invested = h.quantity * h.avgBuyPrice;
    const currentValue = h.quantity * livePrice;
    totalPortfolioValue += currentValue;
    const unrealizedPnlPercent =
      invested > 0 ? Number((((currentValue - invested) / invested) * 100).toFixed(2)) : 0;

    return {
      ...h,
      ticker: h.symbol.replace(/\.(NS|BO)$/, ''),
      sector: q?.sector || h.sector,
      quote: q,
      livePrice: Number(livePrice.toFixed(2)),
      currentValue: Number(currentValue.toFixed(2)),
      unrealizedPnlPercent,
    };
  });

  const sectorWeights = new Map<string, number>();
  const weightBySymbol = new Map<string, number>();
  for (const eh of enrichedHoldings) {
    const wt = totalPortfolioValue > 0 ? (eh.currentValue / totalPortfolioValue) * 100 : 0;
    weightBySymbol.set(eh.symbol.toUpperCase(), wt);
    sectorWeights.set(eh.sector, (sectorWeights.get(eh.sector) ?? 0) + wt);
  }

  // Score candidate replacement pool
  const heldSymbols = new Set(enrichedHoldings.map((h) => h.symbol.toUpperCase()));
  const scoredPool = universeQuotes
    .filter((q) => {
      if (q.price <= 0) return false;
      const sym = q.symbol.toUpperCase();
      // Exclude oversized existing positions from being suggested again
      if ((weightBySymbol.get(sym) ?? 0) >= 14) return false;
      if (q.roce !== null && q.roce < 7) return false;
      return true;
    })
    .map((q) => {
      const scored = scoreUndervaluedCandidate(q, sectorWeights);
      return buildReplacementPick(q, scored);
    })
    .sort((a, b) => b.undervaluedScore - a.undervaluedScore);

  const standaloneIdeas = scoredPool.filter((c) => !heldSymbols.has(c.symbol)).slice(0, 4);

  // Evaluate source holdings for TRIM_PROFIT or EXIT_LAGGARD
  const flaggedSources: Array<{
    holding: (typeof enrichedHoldings)[number];
    actionType: RotationActionType;
    suggestedTrimPercent: number;
    estimatedFreedCapital: number;
    portfolioWeightPercent: number;
    triggerReason: string;
  }> = [];

  for (const eh of enrichedHoldings) {
    const q = eh.quote;
    const weight = weightBySymbol.get(eh.symbol.toUpperCase()) ?? 0;
    const rsi = q?.rsi14 ?? 50;
    const ret6m = q?.return6M ?? null;
    const relNifty6M = ret6m !== null ? ret6m - nifty6M : null;
    const above50 = q?.sma50 ? eh.livePrice >= q.sma50 : null;
    const deepBelow200 = q?.sma200 ? eh.livePrice < q.sma200 * 0.92 : false;
    const pe = q?.peRatio ?? null;
    const roce = q?.roce ?? null;

    if (
      (deepBelow200 && ((ret6m ?? 0) < -8 || (relNifty6M ?? 0) <= -10)) ||
      (roce !== null && roce < 7 && eh.unrealizedPnlPercent < -10)
    ) {
      flaggedSources.push({
        holding: eh,
        actionType: 'EXIT_LAGGARD',
        suggestedTrimPercent: 100,
        estimatedFreedCapital: Math.round(eh.currentValue),
        portfolioWeightPercent: Number(weight.toFixed(1)),
        triggerReason:
          roce !== null && roce < 7
            ? `Low capital efficiency (${roce.toFixed(1)}% ROCE) with ${eh.unrealizedPnlPercent.toFixed(1)}% drawdown — rotate out to stop opportunity bleed.`
            : `Trading below 200-DMA (${ret6m !== null ? `${ret6m.toFixed(1)}% 6M` : 'weak trend'}) and lagging Nifty 50 — redeploy into stronger setups.`,
      });
      continue;
    }

    const isTripleDigitRun = eh.unrealizedPnlPercent >= 85;
    const isOverextendedWinner =
      eh.unrealizedPnlPercent >= 35 &&
      (rsi >= 67 || weight >= 16 || (pe !== null && pe >= 55 && above50 === true));
    const isOversizedWinner = weight >= 22 && eh.unrealizedPnlPercent > 15;

    if (isTripleDigitRun || isOverextendedWinner || isOversizedWinner) {
      const trimPct = isTripleDigitRun
        ? rsi >= 70 || weight >= 18
          ? 45
          : 35
        : isOversizedWinner
        ? 30
        : 30;
      const freed = Math.round(eh.currentValue * (trimPct / 100));
      const reasonParts: string[] = [
        `${eh.unrealizedPnlPercent >= 0 ? '+' : ''}${eh.unrealizedPnlPercent.toFixed(1)}% unrealized gain`,
      ];
      if (rsi >= 67) reasonParts.push(`extended RSI ${rsi.toFixed(1)}`);
      if (pe !== null && pe >= 50) reasonParts.push(`rich ${pe.toFixed(1)}x P/E`);
      if (weight >= 16) reasonParts.push(`${weight.toFixed(1)}% concentration`);

      flaggedSources.push({
        holding: eh,
        actionType: 'TRIM_PROFIT',
        suggestedTrimPercent: trimPct,
        estimatedFreedCapital: freed,
        portfolioWeightPercent: Number(weight.toFixed(1)),
        triggerReason: `Lock partial profits (${reasonParts.join(' · ')}) and rotate ${trimPct}% into undervalued sectors.`,
      });
    }
  }

  // Pair each flagged source with top 2 undervalued replacements prioritizing sector diversity
  const pairs: CapitalRotationPair[] = flaggedSources
    .sort((a, b) => b.estimatedFreedCapital - a.estimatedFreedCapital)
    .map((src, idx) => {
      const preferred = scoredPool
        .filter((cand) => cand.symbol !== src.holding.symbol)
        .sort((a, b) => {
          const aDiffSector = a.sector !== src.holding.sector ? 8 : 0;
          const bDiffSector = b.sector !== src.holding.sector ? 8 : 0;
          return b.undervaluedScore + bDiffSector - (a.undervaluedScore + aDiffSector);
        });

      // Stagger offset slightly across pairs when pool is rich so suggestions aren't identical clones
      const startOffset = preferred.length > 6 ? (idx * 2) % Math.max(1, preferred.length - 4) : 0;
      const picks = preferred.slice(startOffset, startOffset + 2);
      const finalPicks = picks.length >= 2 ? picks : preferred.slice(0, 2);

      return {
        sourceSymbol: src.holding.symbol,
        sourceTicker: src.holding.ticker,
        sourceCompanyName: src.holding.companyName,
        sourceSector: src.holding.sector,
        actionType: src.actionType,
        currentValue: src.holding.currentValue,
        livePrice: src.holding.livePrice,
        unrealizedPnlPercent: src.holding.unrealizedPnlPercent,
        portfolioWeightPercent: src.portfolioWeightPercent,
        suggestedTrimPercent: src.suggestedTrimPercent,
        estimatedFreedCapital: src.estimatedFreedCapital,
        triggerReason: src.triggerReason,
        candidates: finalPicks,
      };
    });

  // Optional Gemini narrative polish for paired rotations
  const { analysisSource, quotaNotice } = await polishRotationPairsWithGemini(pairs);

  const totalEligibleFreedCapital = pairs.reduce((s, p) => s + p.estimatedFreedCapital, 0);
  const trimCount = pairs.filter((p) => p.actionType === 'TRIM_PROFIT').length;
  const exitCount = pairs.filter((p) => p.actionType === 'EXIT_LAGGARD').length;

  const sourceRoces = flaggedSources
    .map((s) => s.holding.quote?.roce)
    .filter((v): v is number => v !== null && v !== undefined);
  const repRoces = pairs
    .flatMap((p) => p.candidates.map((c) => c.roce))
    .filter((v): v is number => v !== null && v !== undefined);

  const avgSourceRoce =
    sourceRoces.length > 0
      ? Number((sourceRoces.reduce((a, b) => a + b, 0) / sourceRoces.length).toFixed(1))
      : null;
  const avgReplacementRoce =
    repRoces.length > 0
      ? Number((repRoces.reduce((a, b) => a + b, 0) / repRoces.length).toFixed(1))
      : null;

  return {
    totalEligibleFreedCapital,
    trimCount,
    exitCount,
    avgSourceRoce,
    avgReplacementRoce,
    pairs,
    standaloneIdeas,
    benchmarkNifty6M: nifty?.return6M ?? null,
    analysisSource,
    quotaNotice,
    generatedAt: new Date().toISOString(),
  };
}
