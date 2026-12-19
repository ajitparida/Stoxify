import { Type, type GoogleGenAI } from '@google/genai';
import {
  createGeminiClient,
  GEMINI_MODEL_CASCADE,
  hasGeminiApiKey,
  safeParseJsonObject,
} from '../lib/gemini.ts';
import type {
  CorporateActionMetrics,
  CorporateAlertCategory,
  CorporateAlertImpact,
  CorporateAlertItem,
  CorporateEarningsMetrics,
} from '../../src/types/market.ts';
import {
  buildDeterministicAlertCopy,
  classifyAnnouncement,
  extractSimpleNumber,
  findCatalogMatch,
  parseRatioFromText,
  parseRsAmountFromText,
  tickerFromSymbol,
} from './alertNormalizationAndCopy.ts';
import { aiSummaryCache } from './alertExchangeFetchers.ts';

function getGeminiClient(): GoogleGenAI | null {
  if (!hasGeminiApiKey()) return null;
  return createGeminiClient();
}

const ALERT_AI_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    impact: { type: Type.STRING, enum: ['POSITIVE', 'NEUTRAL', 'NEGATIVE'] },
    headline: { type: Type.STRING },
    beginnerSummary: { type: Type.STRING },
    proSummary: { type: Type.STRING },
    highlights: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    category: {
      type: Type.STRING,
      enum: ['EARNINGS', 'DIVIDEND', 'SPLIT', 'BONUS', 'BUYBACK'],
    },
    ticker: { type: Type.STRING },
    companyName: { type: Type.STRING },
    periodLabel: { type: Type.STRING },
    revenueCr: { type: Type.NUMBER },
    revenueYoYPct: { type: Type.NUMBER },
    ebitdaCr: { type: Type.NUMBER },
    ebitdaMarginPct: { type: Type.NUMBER },
    patCr: { type: Type.NUMBER },
    patYoYPct: { type: Type.NUMBER },
    eps: { type: Type.NUMBER },
    actionLabel: { type: Type.STRING },
    amountOrRatio: { type: Type.STRING },
    exDate: { type: Type.STRING },
    recordDate: { type: Type.STRING },
  },
  required: ['impact', 'headline', 'beginnerSummary', 'proSummary', 'highlights'],
};

interface GeminiAlertOutput {
  impact?: CorporateAlertImpact;
  headline?: string;
  beginnerSummary?: string;
  proSummary?: string;
  highlights?: string[];
  category?: CorporateAlertCategory;
  ticker?: string;
  companyName?: string;
  periodLabel?: string;
  revenueCr?: number;
  revenueYoYPct?: number;
  ebitdaCr?: number;
  ebitdaMarginPct?: number;
  patCr?: number;
  patYoYPct?: number;
  eps?: number;
  actionLabel?: string;
  amountOrRatio?: string;
  exDate?: string;
  recordDate?: string;
}

async function runGeminiCascade(
  contents:
    | string
    | { parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> },
  systemInstruction: string
): Promise<GeminiAlertOutput | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  for (const candidate of GEMINI_MODEL_CASCADE) {
    try {
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: ALERT_AI_SCHEMA,
        },
      });
      const parsed = safeParseJsonObject<GeminiAlertOutput>(response.text);
      if (parsed) return parsed;
    } catch (err) {
      console.warn(
        `Corporate Alerts Gemini (${candidate.model}) fallback:`,
        err instanceof Error ? err.message : err
      );
    }
  }
  return null;
}

export async function summarizeCorporateAlertWithAi(
  alert: CorporateAlertItem
): Promise<{ alert: CorporateAlertItem; aiPowered: boolean; notice?: string }> {
  const cached = aiSummaryCache.get(alert.id);
  if (cached && cached.aiSummarized) {
    return { alert: cached, aiPowered: true };
  }

  const prompt = [
    `Analyze this Indian stock exchange corporate disclosure for ${alert.companyName} (${alert.ticker}).`,
    `Category: ${alert.category}`,
    `Headline: ${alert.headline}`,
    alert.earningsMetrics ? `Known Earnings Metrics: ${JSON.stringify(alert.earningsMetrics)}` : '',
    alert.actionMetrics
      ? `Known Corporate Action Metrics: ${JSON.stringify(alert.actionMetrics)}`
      : '',
    `Existing Highlights: ${alert.highlights.join(' | ')}`,
    'Produce a crisp Tijori Alerts-style brief with:',
    '1. beginnerSummary: 1-2 short plain-English sentences explaining what this means for a retail shareholder.',
    '2. proSummary: 1-2 tight institutional sentences focusing on margins, YoY trajectory, yield, or capital allocation.',
    '3. highlights: 3 concise scannable bullet points (no emojis, include exact numbers when known).',
    '4. impact: POSITIVE, NEUTRAL, or NEGATIVE based strictly on financial facts.',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = await runGeminiCascade(
    prompt,
    'You are an institutional Indian equity filing analyst creating ultra-concise Tijori Alerts style corporate briefs. Never invent numbers that are not provided.'
  );

  if (!parsed) {
    return {
      alert,
      aiPowered: false,
      notice:
        'Using factual exchange metrics (Gemini AI quota unavailable or key not configured).',
    };
  }

  const updated: CorporateAlertItem = {
    ...alert,
    impact:
      parsed.impact && ['POSITIVE', 'NEUTRAL', 'NEGATIVE'].includes(parsed.impact)
        ? parsed.impact
        : alert.impact,
    headline: parsed.headline?.trim() ? parsed.headline.trim().slice(0, 180) : alert.headline,
    beginnerSummary: parsed.beginnerSummary?.trim() || alert.beginnerSummary,
    proSummary: parsed.proSummary?.trim() || alert.proSummary,
    highlights:
      Array.isArray(parsed.highlights) && parsed.highlights.length > 0
        ? parsed.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 4)
        : alert.highlights,
    aiSummarized: true,
  };

  aiSummaryCache.set(updated.id, updated);
  return { alert: updated, aiPowered: true };
}

export async function analyzeUploadedFilingPdf(params: {
  fileName: string;
  base64Data: string;
  mimeType: string;
  hintSymbol?: string;
}): Promise<{ alert: CorporateAlertItem; aiPowered: boolean; notice?: string }> {
  const cleanMime = params.mimeType === 'application/pdf' ? 'application/pdf' : 'text/plain';
  const cleanBase64 = (params.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanBase64 || cleanBase64.length > 16_000_000) {
    throw new Error('Filing PDF must be non-empty and under 12 MB.');
  }

  const hintCatalog = params.hintSymbol ? findCatalogMatch(params.hintSymbol) : null;

  const promptText = [
    `Extract a Tijori Alerts-style structured summary from this Indian stock exchange corporate filing (${params.fileName}).`,
    hintCatalog ? `User symbol hint: ${hintCatalog.ticker} (${hintCatalog.name})` : '',
    'Focus on:',
    '- If Quarterly/Annual Financial Results (EARNINGS): extract Revenue (in ₹ Cr), Revenue YoY %, EBITDA (₹ Cr), EBITDA Margin %, Net Profit / PAT (₹ Cr), PAT YoY %, EPS, and periodLabel (e.g. Q3 FY26).',
    '- If Dividend / Stock Split / Bonus / Buyback: extract actionLabel, amountOrRatio (e.g. "₹14 / share" or "1:5"), exDate (YYYY-MM-DD if stated), and recordDate (YYYY-MM-DD if stated).',
    '- Provide both beginnerSummary (plain English for new investors) and proSummary (institutional readout), plus 3-4 crisp bullet highlights.',
  ]
    .filter(Boolean)
    .join('\n');

  const parsed = await runGeminiCascade(
    {
      parts: [
        {
          inlineData: {
            mimeType: cleanMime,
            data: cleanBase64,
          },
        },
        { text: promptText },
      ],
    },
    'You are a precision Indian corporate filings parser (BSE/NSE). Extract exact financial numbers in ₹ Crore where reported. Never fabricate figures; omit optional numeric fields if absent.'
  );

  if (!parsed) {
    // Deterministic fallback for plain text / unavailable Gemini
    const fallbackText =
      cleanMime === 'text/plain'
        ? Buffer.from(cleanBase64, 'base64').toString('utf8')
        : params.fileName;
    const inferredCat = classifyAnnouncement(fallbackText, '', '') || 'EARNINGS';
    const ticker = hintCatalog?.ticker || tickerFromSymbol(params.hintSymbol || 'FILING');
    const symbol = hintCatalog?.symbol || `${ticker}.NS`;
    const companyName = hintCatalog?.name || ticker;
    const revCr = extractSimpleNumber(fallbackText, /revenue[^0-9]{0,20}([0-9,]+(?:\.[0-9]+)?)/i);
    const patCr = extractSimpleNumber(
      fallbackText,
      /(?:pat|net profit)[^0-9]{0,20}([0-9,]+(?:\.[0-9]+)?)/i
    );
    const earningsMetrics: CorporateEarningsMetrics | null =
      inferredCat === 'EARNINGS'
        ? {
            periodLabel: 'Uploaded Filing',
            revenueCr: revCr,
            revenueYoYPct: null,
            ebitdaCr: null,
            ebitdaMarginPct: null,
            patCr,
            patYoYPct: null,
            eps: null,
          }
        : null;
    const actionMetrics: CorporateActionMetrics | null =
      inferredCat !== 'EARNINGS'
        ? {
            actionLabel: inferredCat,
            amountOrRatio:
              parseRsAmountFromText(fallbackText) || parseRatioFromText(fallbackText) || 'See PDF',
            yieldPct: null,
            exDate: null,
            recordDate: null,
            daysUntilExDate: null,
          }
        : null;

    const copy = buildDeterministicAlertCopy({
      ticker,
      companyName,
      category: inferredCat,
      headline: `Uploaded Filing: ${params.fileName.slice(0, 120)}`,
      earningsMetrics,
      actionMetrics,
    });

    return {
      aiPowered: false,
      notice:
        'Gemini PDF extraction quota reached or API key unavailable — showing filename/text fallback.',
      alert: {
        id: `pdf_${ticker}_${Date.now()}`,
        symbol,
        ticker,
        companyName,
        sector: hintCatalog?.sector || 'Indian Equities',
        category: inferredCat,
        source: 'UPLOADED_PDF',
        impact: copy.impact,
        publishedAt: new Date().toISOString(),
        headline: `Uploaded Filing: ${params.fileName.slice(0, 120)}`,
        beginnerSummary: copy.beginnerSummary,
        proSummary: copy.proSummary,
        highlights: copy.highlights,
        earningsMetrics,
        actionMetrics,
        filingUrl: null,
        aiSummarized: false,
        trackedReason: 'CUSTOM',
      },
    };
  }

  const matchedCatalog =
    findCatalogMatch(parsed.ticker || '') ||
    findCatalogMatch(parsed.companyName || '') ||
    hintCatalog;

  const ticker = (
    matchedCatalog?.ticker ||
    (parsed.ticker || '').toUpperCase().replace(/[^A-Z0-9&-]/g, '') ||
    tickerFromSymbol(params.hintSymbol || 'FILING')
  ).slice(0, 20);
  const symbol = matchedCatalog?.symbol || `${ticker}.NS`;
  const companyName = matchedCatalog?.name || parsed.companyName?.trim() || ticker;
  const category: CorporateAlertCategory =
    parsed.category &&
    (['EARNINGS', 'DIVIDEND', 'SPLIT', 'BONUS', 'BUYBACK'] as const).includes(parsed.category)
      ? parsed.category
      : 'EARNINGS';

  const hasEarningsNumbers =
    typeof parsed.revenueCr === 'number' ||
    typeof parsed.ebitdaCr === 'number' ||
    typeof parsed.patCr === 'number' ||
    category === 'EARNINGS';

  const earningsMetrics: CorporateEarningsMetrics | null = hasEarningsNumbers
    ? {
        periodLabel: parsed.periodLabel?.trim() || 'Latest Filing',
        revenueCr: typeof parsed.revenueCr === 'number' ? parsed.revenueCr : null,
        revenueYoYPct: typeof parsed.revenueYoYPct === 'number' ? parsed.revenueYoYPct : null,
        ebitdaCr: typeof parsed.ebitdaCr === 'number' ? parsed.ebitdaCr : null,
        ebitdaMarginPct: typeof parsed.ebitdaMarginPct === 'number' ? parsed.ebitdaMarginPct : null,
        patCr: typeof parsed.patCr === 'number' ? parsed.patCr : null,
        patYoYPct: typeof parsed.patYoYPct === 'number' ? parsed.patYoYPct : null,
        eps: typeof parsed.eps === 'number' ? parsed.eps : null,
      }
    : null;

  const cleanIsoDate = (raw?: string): string | null =>
    raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim()) ? raw.trim() : null;

  const exDate = cleanIsoDate(parsed.exDate);
  const recordDate = cleanIsoDate(parsed.recordDate);
  const daysUntilExDate = exDate
    ? Math.round((new Date(exDate).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
    : null;

  const actionMetrics: CorporateActionMetrics | null =
    category !== 'EARNINGS'
      ? {
          actionLabel: parsed.actionLabel?.trim() || category,
          amountOrRatio: parsed.amountOrRatio?.trim() || 'See PDF details',
          yieldPct: null,
          exDate,
          recordDate,
          daysUntilExDate,
        }
      : null;

  const alert: CorporateAlertItem = {
    id: `pdf_${ticker}_${Date.now()}`,
    symbol,
    ticker,
    companyName,
    sector: matchedCatalog?.sector || 'Indian Equities',
    category,
    source: 'UPLOADED_PDF',
    impact:
      parsed.impact && ['POSITIVE', 'NEUTRAL', 'NEGATIVE'].includes(parsed.impact)
        ? parsed.impact
        : 'NEUTRAL',
    publishedAt: new Date().toISOString(),
    headline: parsed.headline?.trim() || `${companyName} Corporate Filing Brief`,
    beginnerSummary:
      parsed.beginnerSummary?.trim() ||
      `${companyName} published a corporate disclosure. Review the key financial highlights below.`,
    proSummary:
      parsed.proSummary?.trim() || `${companyName} filing parsed via Gemini multimodal extraction.`,
    highlights:
      Array.isArray(parsed.highlights) && parsed.highlights.length > 0
        ? parsed.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 4)
        : ['Extracted from uploaded exchange filing PDF.'],
    earningsMetrics,
    actionMetrics,
    filingUrl: null,
    aiSummarized: true,
    trackedReason: 'CUSTOM',
  };

  aiSummaryCache.set(alert.id, alert);
  return { alert, aiPowered: true };
}
