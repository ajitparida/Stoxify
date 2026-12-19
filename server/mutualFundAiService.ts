import { Type } from '@google/genai';
import {
  createGeminiClient,
  GEMINI_MODEL_CASCADE,
  isQuotaOrRateLimitError as isQuotaError,
  safeParseJsonObject,
} from './lib/gemini.ts';
import type {
  AnalyzedMutualFund,
  HorizonProjection,
  MfAiSwitchAdviceResponse,
  MutualFundSummaryMetrics,
} from '../src/types/market.ts';
import {
  parseMutualFundImport,
  resolveAmfiMatch,
  type MfImportFileInput,
} from './mfAi/mfImportParser.ts';
import {
  aggregateMfPortfolioProjection,
  buildDeterministicMfAdvice,
  buildDeterministicMfRecommendation,
  buildMfHorizonProjection,
} from './mfAi/mfSwitchProjectionAndFallback.ts';

export { parseMutualFundImport, resolveAmfiMatch, type MfImportFileInput };

interface RawGeminiMfRec {
  schemeCode: string;
  actionSummary: string;
  executionSteps: string;
  p6m?: number;
  p1y?: number;
  cagr5y?: number;
  cagr10y?: number;
}

export async function generateMfSwitchAdvice(params: {
  funds: AnalyzedMutualFund[];
  summary: MutualFundSummaryMetrics;
}): Promise<MfAiSwitchAdviceResponse> {
  if (!process.env.GEMINI_API_KEY) {
    return buildDeterministicMfAdvice(
      params.funds,
      params.summary,
      'Gemini API key is not configured — showing quantitative AMFI switch & tax execution plan instead. Configure a key in Settings > Secrets to enable LLM commentary.'
    );
  }

  const ai = createGeminiClient();
  const MF_AI_BATCH_SIZE = 30;

  const compactSnapshot = params.funds.map((f) => ({
    schemeCode: f.holding.schemeCode,
    schemeName: f.holding.schemeName,
    planType: f.holding.planType,
    category: f.holding.category,
    currentValue: f.currentValue,
    unrealizedGain: f.unrealizedGain,
    grade: f.reportCardGrade,
    return1Y: f.return1Y,
    return3Y: f.return3Y,
    return5Y: f.return5Y,
    alpha3Y: f.alpha3Y,
    sharpeRatio: f.sharpeRatio,
    ter: f.estExpenseRatio,
    action: f.switchSuggestion.action,
    timingVerdict: f.switchSuggestion.timingVerdict,
    targetSchemeName: f.switchSuggestion.targetSchemeName,
    annualCommissionSaved: f.switchSuggestion.annualCommissionSaved,
    estimatedExitLoad: f.switchSuggestion.estimatedExitLoad,
    estimatedTax: f.switchSuggestion.estimatedTax,
    daysUntilExitLoadFree: f.switchSuggestion.daysUntilExitLoadFree,
  }));

  const batches: Array<typeof compactSnapshot> = [];
  for (let i = 0; i < compactSnapshot.length; i += MF_AI_BATCH_SIZE) {
    batches.push(compactSnapshot.slice(i, i + MF_AI_BATCH_SIZE));
  }

  let usedFallbackEngine = false;
  let quotaHit = false;

  const batchResponses = await Promise.all(
    batches.map(async (batch, idx) => {
      const prompt = `You are a Stoxify SEBI-grade Indian Mutual Fund portfolio advisor. Review this investor's live mutual fund analytics and switch simulation (${idx === 0 ? 'Full Summary + Batch 1' : `Continuation Batch ${idx + 1} of ${batches.length}`}):
Summary: ${JSON.stringify(params.summary)}
Holdings in Batch (${batch.length} schemes): ${JSON.stringify(batch)}

Provide a concise, actionable switch execution plan in Indian Rupees (₹), factoring in Regular->Direct commission leaks, underperforming peer switches, 1-year exit load windows, and ₹1.25L annual Equity LTCG exemption harvesting. For EVERY scheme in this batch also output realistic expected return/CAGR predictions: p6m (6-month total %), p1y (1-year total %), cagr5y (5-year annualized % CAGR), and cagr10y (10-year annualized % CAGR).`;

      const schema = {
        type: Type.OBJECT,
        properties: {
          portfolioVerdict: { type: Type.STRING },
          priorityMove: { type: Type.STRING },
          taxOptimizationNote: { type: Type.STRING },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                schemeCode: { type: Type.STRING },
                actionSummary: { type: Type.STRING },
                executionSteps: { type: Type.STRING },
                p6m: { type: Type.NUMBER },
                p1y: { type: Type.NUMBER },
                cagr5y: { type: Type.NUMBER },
                cagr10y: { type: Type.NUMBER },
              },
              required: ['schemeCode', 'actionSummary', 'executionSteps'],
            },
          },
        },
        required: [
          'portfolioVerdict',
          'priorityMove',
          'taxOptimizationNote',
          'recommendations',
        ],
      };

      for (const candidate of GEMINI_MODEL_CASCADE) {
        try {
          const response = await ai.models.generateContent({
            model: candidate.model,
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
              responseMimeType: 'application/json',
              responseSchema: schema,
            },
          });

          const parsed = safeParseJsonObject<{
            portfolioVerdict: string;
            priorityMove: string;
            taxOptimizationNote: string;
            recommendations: RawGeminiMfRec[];
          }>(response.text);
          if (parsed) return parsed;
        } catch (err) {
          if (isQuotaError(err)) {
            quotaHit = true;
            continue;
          }
          break;
        }
      }

      usedFallbackEngine = true;
      const batchCodes = new Set(batch.map((b) => b.schemeCode));
      const batchFunds = params.funds.filter((f) => batchCodes.has(f.holding.schemeCode));
      const det = buildDeterministicMfAdvice(batchFunds, params.summary);
      return {
        portfolioVerdict: det.portfolioVerdict,
        priorityMove: det.priorityMove,
        taxOptimizationNote: det.taxOptimizationNote,
        recommendations: det.recommendations.map((rec) => ({
          ...rec,
          p6m: rec.projection?.return6MPercent,
          p1y: rec.projection?.return1YPercent,
          cagr5y: rec.projection?.cagr5YPercent,
          cagr10y: rec.projection?.cagr10YPercent,
        })),
      };
    })
  );

  const primary = batchResponses[0] || {
    portfolioVerdict: 'Mutual fund portfolio evaluated.',
    priorityMove: '',
    taxOptimizationNote: '',
    recommendations: [],
  };

  const allRecommendations = batchResponses.flatMap((b) =>
    Array.isArray(b.recommendations) ? b.recommendations : []
  );

  const fundByCode = new Map(params.funds.map((f) => [f.holding.schemeCode, f]));
  const guardrailWarnings: string[] = [];
  const seenCodes = new Set<string>();
  const validatedRecs: MfAiSwitchAdviceResponse['recommendations'] = [];
  const recProjMap = new Map<string, HorizonProjection>();

  for (const rec of allRecommendations) {
    const cleanCode = String(rec.schemeCode || '').replace(/[^0-9]/g, '');
    if (!cleanCode || seenCodes.has(cleanCode)) continue;
    const matched = fundByCode.get(cleanCode);
    if (!matched) {
      guardrailWarnings.push(
        `Filtered out unverified AI scheme recommendation (#${rec.schemeCode}) not present in your analyzed portfolio.`
      );
      continue;
    }
    seenCodes.add(cleanCode);
    if (
      matched.switchSuggestion.timingVerdict === 'WAIT_EXIT_LOAD' &&
      /redeem all|switch entire|exit immediately/i.test(
        `${rec.actionSummary} ${rec.executionSteps}`
      )
    ) {
      guardrailWarnings.push(
        `Guardrail notice for #${cleanCode} (${matched.holding.schemeName.split(' - ')[0]}): Deterministic engine flags active ${matched.switchSuggestion.exitLoadRuleLabel || 'exit-load / ELSS lock-in'} window — prefer staggering or waiting.`
      );
    }
    const projection = buildMfHorizonProjection(matched, {
      p6m: rec.p6m,
      p1y: rec.p1y,
      cagr5y: rec.cagr5y,
      cagr10y: rec.cagr10y,
    });
    recProjMap.set(cleanCode, projection);
    validatedRecs.push({
      schemeCode: cleanCode,
      actionSummary: rec.actionSummary,
      executionSteps: rec.executionSteps,
      projection,
    });
  }

  for (const f of params.funds) {
    if (!seenCodes.has(f.holding.schemeCode)) {
      const detRec = buildDeterministicMfRecommendation(f);
      validatedRecs.push(detRec);
      if (detRec.projection) recProjMap.set(f.holding.schemeCode, detRec.projection);
      seenCodes.add(f.holding.schemeCode);
    }
  }

  return {
    portfolioVerdict: primary.portfolioVerdict,
    priorityMove: primary.priorityMove,
    taxOptimizationNote: primary.taxOptimizationNote,
    portfolioProjection: aggregateMfPortfolioProjection(params.funds, recProjMap),
    recommendations: validatedRecs,
    guardrailWarnings,
    generatedAt: new Date().toISOString(),
    analysisSource: usedFallbackEngine ? 'fallback_engine' : 'gemini',
    quotaNotice: usedFallbackEngine
      ? quotaHit
        ? 'Gemini free-tier daily quota (20 requests/day) was reached, so Stoxify generated this plan using its deterministic AMFI Commission, Tax & Exit-Load Engine. To restore LLM narrative insights, select a billing-enabled Gemini API key in Settings > Secrets.'
        : 'Generated via Stoxify deterministic AMFI Commission, Tax & Exit-Load Engine due to transient LLM unavailability.'
      : undefined,
  };
}
