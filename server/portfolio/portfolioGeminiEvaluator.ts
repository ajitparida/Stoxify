import { Type, type GoogleGenAI } from '@google/genai';
import {
  createGeminiClient,
  GEMINI_MODEL_CASCADE,
  isQuotaOrRateLimitError,
  safeParseJsonObject,
} from '../lib/gemini.ts';
import type {
  ConfidenceBreakdown,
  HoldingAiRating,
  LiveFundamentalsSnapshot,
} from '../../src/types/market.ts';
import {
  evaluateBatchQuantFallback,
  RATING_CRITERIA,
  type EnrichedTelemetryItem,
  type RawGeminiRating,
} from './portfolioGuardrailsAndProjections.ts';

export async function evaluateTelemetryBatch(params: {
  ai: GoogleGenAI;
  batch: EnrichedTelemetryItem[];
  nifty: { price: number; changePercent: number; return6M: number | null } | null;
  includeExecutiveSummary: boolean;
  sectorBreakdownText: string;
}): Promise<{
  overallSummary?: string;
  diversificationNote?: string;
  actionPriority?: string;
  ratings: HoldingAiRating[];
  usedFallbackEngine: boolean;
  quotaExhausted?: boolean;
}> {
  const { ai, batch, nifty, includeExecutiveSummary, sectorBreakdownText } = params;

  // Strip null/redundant fields & pretty indentation to minimize prompt tokens and maximize batch size
  const compactTelemetry = batch.map((t) => ({
    s: t.symbol,
    sec: t.sector,
    cap: t.capCategory,
    ltp: t.livePrice,
    pnlPct: t.unrealizedPnlPercent,
    wtPct: t.portfolioWeightPercent,
    ...(t.rsi14 !== null ? { rsi: t.rsi14 } : {}),
    ...(t.sma50 !== null ? { sma50: t.sma50 } : {}),
    ...(t.sma200 !== null ? { sma200: t.sma200 } : {}),
    ...(t.return6M !== null ? { r6m: t.return6M } : {}),
    ...(t.roce !== null ? { roce: t.roce } : {}),
    ...(t.peRatio !== null ? { pe: t.peRatio } : {}),
    ...(t.confidence ? { confPct: t.confidence.overallScore } : {}),
    ...(t.confidence?.totalAdjustment ? { confAdj: t.confidence.totalAdjustment } : {}),
    ...(typeof t.fundamentals?.daysToEarnings === 'number' &&
    t.fundamentals.daysToEarnings >= 0 &&
    t.fundamentals.daysToEarnings <= 14
      ? { daysToEarnings: t.fundamentals.daysToEarnings }
      : {}),
    ...(t.fundamentals?.earningsRiskFlag && t.fundamentals.nextEarningsDate
      ? { earnings: t.fundamentals.nextEarningsDate }
      : {}),
    beta: t.beta,
  }));

  const summaryHint = includeExecutiveSummary
    ? sectorBreakdownText
      ? `Sector weights: ${sectorBreakdownText}. Return portfolio overallSummary, diversificationNote, actionPriority.`
      : 'Return portfolio overallSummary, diversificationNote, actionPriority.'
    : 'Use short placeholder strings for overallSummary, diversificationNote, and actionPriority (continuation batch).';

  const prompt = `Rate EVERY Indian NSE/BSE stock in the JSON array (${compactTelemetry.length} items) with BUY, HOLD, or EXIT, and estimate expected return/CAGR forecasts (p1m, p3m, p6m, p1y, cagr5y, cagr10y).
Nifty50: level=${nifty ? nifty.price : 'N/A'}, 1D=${nifty ? `${nifty.changePercent}%` : 'N/A'}, 6M=${nifty?.return6M ?? 'N/A'}%.
${summaryHint}
Fields: s=symbol, ltp=livePrice, pnlPct=unrealizedPnl%, wtPct=portfolioWeight%, rsi=RSI14, sma50/sma200, r6m=6M return%, roce, pe, beta.
${RATING_CRITERIA} Keep headline (<=12 words), rationale (<=22 words), and keyRisk (<=16 words) crisp and single-line (no raw newlines or unescaped quotes), and set realistic INR suggestedTarget and suggestedStopLoss relative to ltp plus p1m/p3m/p6m/p1y total % and cagr5y/cagr10y annual % CAGR.
Data:${JSON.stringify(compactTelemetry)}`;

  const schema = {
    type: Type.OBJECT,
    properties: {
      overallSummary: { type: Type.STRING },
      diversificationNote: { type: Type.STRING },
      actionPriority: { type: Type.STRING },
      ratings: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            symbol: { type: Type.STRING },
            rating: { type: Type.STRING, enum: ['BUY', 'HOLD', 'EXIT'] },
            conviction: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
            headline: { type: Type.STRING },
            rationale: { type: Type.STRING },
            keyRisk: { type: Type.STRING },
            suggestedTarget: { type: Type.NUMBER },
            suggestedStopLoss: { type: Type.NUMBER },
            p1m: { type: Type.NUMBER },
            p3m: { type: Type.NUMBER },
            p6m: { type: Type.NUMBER },
            p1y: { type: Type.NUMBER },
            cagr5y: { type: Type.NUMBER },
            cagr10y: { type: Type.NUMBER },
          },
          required: [
            'symbol',
            'rating',
            'conviction',
            'headline',
            'rationale',
            'keyRisk',
            'suggestedTarget',
            'suggestedStopLoss',
          ],
        },
      },
    },
    required: ['overallSummary', 'diversificationNote', 'actionPriority', 'ratings'],
  };

  let lastError: unknown;
  for (const candidate of GEMINI_MODEL_CASCADE) {
    try {
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          maxOutputTokens: 8192,
          systemInstruction:
            'You are a quantitative Indian equity portfolio analyst. Output concise, objective, data-grounded portfolio diagnostics in strictly valid JSON. Rate every holding provided.',
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });

      const parsed = safeParseJsonObject<{
        overallSummary?: string;
        diversificationNote?: string;
        actionPriority?: string;
        ratings?: HoldingAiRating[];
      }>(response.text);

      if (!parsed) {
        lastError = new Error(`Malformed or truncated JSON response from ${candidate.model}`);
        continue;
      }

      const ratings = Array.isArray(parsed.ratings)
        ? parsed.ratings.filter((r) => Boolean(r && typeof r.symbol === 'string' && r.rating))
        : [];
      if (ratings.length > 0) {
        // Fill any omitted symbols in this batch via quantitative fallback so no holding is dropped
        const ratedSet = new Set(ratings.map((r) => r.symbol.toUpperCase()));
        const missingItems = batch.filter((item) => !ratedSet.has(item.symbol.toUpperCase()));
        const supplementedRatings =
          missingItems.length > 0
            ? [
                ...ratings,
                ...evaluateBatchQuantFallback({
                  batch: missingItems,
                  nifty,
                  sectorBreakdownText,
                  includeExecutiveSummary: false,
                }).ratings,
              ]
            : ratings;

        return {
          overallSummary: parsed.overallSummary,
          diversificationNote: parsed.diversificationNote,
          actionPriority: parsed.actionPriority,
          ratings: supplementedRatings,
          usedFallbackEngine: false,
        };
      }
      lastError = new Error(`Empty ratings array returned from ${candidate.model}`);
    } catch (err) {
      lastError = err;
    }
  }

  const quotaExhausted = isQuotaOrRateLimitError(lastError);
  if (lastError && !quotaExhausted) {
    console.warn('Portfolio AI batch fell back to quantitative engine:', lastError);
  }

  return {
    ...evaluateBatchQuantFallback({
      batch,
      nifty,
      sectorBreakdownText,
      includeExecutiveSummary,
    }),
    quotaExhausted,
  };
}

export async function evaluateSingleSymbolWithGemini(params: {
  symbol: string;
  exchange: string;
  telemetryItem: EnrichedTelemetryItem;
  liveFundamentals: LiveFundamentalsSnapshot | null;
  confidence: ConfidenceBreakdown;
  nifty: { price: number; changePercent: number; return6M: number | null } | null;
  skipAi?: boolean;
}): Promise<{ rawRatings: RawGeminiRating[]; usedFallback: boolean }> {
  const { symbol, exchange, telemetryItem, liveFundamentals, confidence, nifty, skipAi } = params;

  if (skipAi || !process.env.GEMINI_API_KEY) {
    const fallback = evaluateBatchQuantFallback({
      batch: [telemetryItem],
      nifty,
      sectorBreakdownText: telemetryItem.sector || 'Equities',
      includeExecutiveSummary: false,
    });
    return { rawRatings: fallback.ratings, usedFallback: true };
  }

  const ai = createGeminiClient();
  const compactPayload = {
    symbol: telemetryItem.symbol,
    name: telemetryItem.companyName,
    exchange,
    sector: telemetryItem.sector,
    cap: telemetryItem.capCategory,
    ltp: telemetryItem.livePrice,
    dayChgPct: telemetryItem.dayChangePercent,
    rsi14: telemetryItem.rsi14,
    sma50: telemetryItem.sma50,
    sma200: telemetryItem.sma200,
    r1m: telemetryItem.return1M,
    r3m: telemetryItem.return3M,
    r6m: telemetryItem.return6M,
    r1y: telemetryItem.return1Y,
    roce: telemetryItem.roce,
    roe: liveFundamentals?.roePct ?? null,
    revGrowthPct: liveFundamentals?.revenueGrowthPct ?? null,
    earnGrowthPct: liveFundamentals?.earningsGrowthPct ?? null,
    pe: telemetryItem.peRatio,
    fwdPe: liveFundamentals?.forwardPE ?? null,
    de: telemetryItem.debtToEquity,
    nextEarningsDate: liveFundamentals?.nextEarningsDate ?? null,
    daysToEarnings: liveFundamentals?.daysToEarnings ?? null,
    confidenceScore: confidence.overallScore,
    baseConfidenceScore: confidence.baseScore ?? confidence.overallScore,
    confidenceAdjustment: confidence.totalAdjustment ?? 0,
    beta: telemetryItem.beta,
    volRatio: telemetryItem.volumeRatio,
  };

  const prompt = `Evaluate this single Indian NSE/BSE stock or index (${telemetryItem.symbol}) and provide a forward outlook with 1-month (p1m), 3-month (p3m), 6-month (p6m), 1-year (p1y), 5-year annual CAGR (cagr5y), and 10-year annual CAGR (cagr10y) return estimates.
Nifty50 benchmark: level=${nifty ? nifty.price : 'N/A'}, 1D=${nifty ? `${nifty.changePercent}%` : 'N/A'}, 6M=${nifty?.return6M ?? 'N/A'}%.
${RATING_CRITERIA}
Give:
- rating: BUY, HOLD, or EXIT (strictly applying the criteria above)
- conviction: High, Medium, or Low
- headline: crisp 1-sentence technical + fundamental thesis
- rationale: 1-2 concise sentences citing live price, 50/200-DMA alignment, RSI-14, ROCE/valuation, or Nifty relative strength
- keyRisk: 1 concise sentence on primary downside risk
- suggestedTarget & suggestedStopLoss: realistic INR levels relative to LTP
- p1m, p3m, p6m & p1y: expected cumulative percentage price return over next 1 month, 3 months, 6 months, and 1 year
- cagr5y & cagr10y: expected annualized CAGR percentage over 5-year and 10-year compounding horizons
Data: ${JSON.stringify(compactPayload)}`;

  const singleSchema = {
    type: Type.OBJECT,
    properties: {
      rating: { type: Type.STRING, enum: ['BUY', 'HOLD', 'EXIT'] },
      conviction: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
      headline: { type: Type.STRING },
      rationale: { type: Type.STRING },
      keyRisk: { type: Type.STRING },
      suggestedTarget: { type: Type.NUMBER },
      suggestedStopLoss: { type: Type.NUMBER },
      p1m: { type: Type.NUMBER },
      p3m: { type: Type.NUMBER },
      p6m: { type: Type.NUMBER },
      p1y: { type: Type.NUMBER },
      cagr5y: { type: Type.NUMBER },
      cagr10y: { type: Type.NUMBER },
    },
    required: [
      'rating',
      'conviction',
      'headline',
      'rationale',
      'keyRisk',
      'suggestedTarget',
      'suggestedStopLoss',
      'p1m',
      'p3m',
      'p6m',
      'p1y',
      'cagr5y',
      'cagr10y',
    ],
  };

  let rawRatings: RawGeminiRating[] = [];
  let usedFallback = false;
  let lastError: unknown;

  for (const candidate of GEMINI_MODEL_CASCADE) {
    try {
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          systemInstruction:
            'You are a quantitative Indian equity analyst for Stoxify. Produce crisp, objective JSON outlooks strictly grounded in the live market telemetry.',
          responseMimeType: 'application/json',
          responseSchema: singleSchema,
        },
      });

      const parsed = safeParseJsonObject<Omit<RawGeminiRating, 'symbol'>>(response.text);
      if (parsed?.rating) {
        rawRatings = [{ ...parsed, symbol }];
        break;
      }
      lastError = new Error(`Malformed or empty JSON outlook from ${candidate.model}`);
    } catch (err) {
      lastError = err;
    }
  }

  if (rawRatings.length === 0) {
    const fallback = evaluateBatchQuantFallback({
      batch: [telemetryItem],
      nifty,
      sectorBreakdownText: telemetryItem.sector || 'Equities',
      includeExecutiveSummary: false,
    });
    rawRatings = fallback.ratings;
    usedFallback = true;
  }

  if (usedFallback && lastError && !isQuotaOrRateLimitError(lastError)) {
    console.warn(`AI outlook fell back to quantitative engine for ${symbol}:`, lastError);
  }

  return { rawRatings, usedFallback };
}
