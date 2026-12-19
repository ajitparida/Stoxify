import { Type, type GoogleGenAI } from '@google/genai';
import {
  createGeminiClient,
  GEMINI_MODEL_CASCADE,
  isQuotaOrRateLimitError as isQuotaError,
  safeParseJsonObject,
} from '../lib/gemini.ts';
import { fetchMfSchemeSeries, searchMutualFunds } from '../mutualFundService.ts';
import type {
  MutualFundImportParseResponse,
  ParsedMutualFundImportRow,
} from '../../src/types/market.ts';

export interface MfImportFileInput {
  mimeType: string;
  data: string;
  fileName?: string;
}

interface GeminiMfRow {
  rawSchemeName: string;
  planType: string;
  optionType: string;
  units: number;
  avgNav: number;
  investedAmount: number;
  currentValue: number;
  latestNavShown: number;
  returnsPercent: number;
  purchaseDate: string;
  isSip: boolean;
  monthlySipAmount: number;
  folioNumber: string;
  confidence: string;
  notes: string;
}

interface GeminiMfParsePayload {
  sourceDetected?: string;
  portfolioTotals?: {
    totalInvested?: number;
    totalCurrent?: number;
  };
  holdings?: GeminiMfRow[];
  warnings?: string[];
}

const DIRECT_DEFAULT_BROKERS =
  /\b(groww|zerodha|coin|kuvera|paytm\s*money|indmoney|mfcentral|mf\s*central)\b/i;

const REGULAR_DEFAULT_BROKERS =
  /\b(nj\s*wealth|prudent|fundsindia|icici\s*direct|hdfc\s*sec|kotak\s*sec|sharekhan|motilal\s*oswal\s*wealth|distributor|arn-)\b/i;

const MF_IMPORT_PROMPT_RULES = `Rules:
1. Capture the complete scheme name as rawSchemeName (preserve "Direct", "Regular", "Growth", or "IDCW" if visible).
2. Plan detection rules (IMPORTANT):
   - Set planType to "Regular" ONLY if "Regular", "Reg", "Regular Plan", or a distributor/ARN is explicitly indicated, or if the screenshot is from a distributor platform (e.g., NJ Wealth, bank wealth portal).
   - Set planType to "Direct" if "Direct" or "Dir" is printed OR if the app is a Direct-plan platform (Groww, Zerodha Coin, Kuvera, Paytm Money, INDmoney, MFCentral Direct) and "Regular" is not printed.
   - Otherwise set planType to "Unknown".
3. Set optionType to "IDCW" if Dividend/IDCW/Payout/Reinvestment is mentioned, otherwise "Growth".
4. Extract BOTH investedAmount (total invested in INR) and currentValue (current market value in INR) accurately for each scheme, stripping Indian commas (e.g. 7,69,722.31 -> 769722.31) and currency symbols.
5. Extract units and avgNav ONLY if explicitly visible in the image/statement. NEVER guess, estimate, or invent placeholder units or avgNav (output 0 if not printed). If portfolio header totals ("Total investment", "Current value") are visible, extract them into portfolioTotals.
6. Extract latestNavShown and returnsPercent if visible, otherwise 0.
7. Format purchaseDate as YYYY-MM-DD if visible; otherwise leave empty string. Extract folioNumber and monthlySipAmount if visible, and set isSip = true if SIP is indicated.`;

const MF_IMPORT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    sourceDetected: {
      type: Type.STRING,
      description:
        'Detected app or statement format (e.g., Groww, Zerodha Coin, Kuvera, Paytm Money, INDmoney, MFCentral, CAMS CAS PDF).',
    },
    portfolioTotals: {
      type: Type.OBJECT,
      properties: {
        totalInvested: { type: Type.NUMBER },
        totalCurrent: { type: Type.NUMBER },
      },
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    holdings: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          rawSchemeName: { type: Type.STRING },
          planType: { type: Type.STRING },
          optionType: { type: Type.STRING },
          units: { type: Type.NUMBER },
          avgNav: { type: Type.NUMBER },
          investedAmount: { type: Type.NUMBER },
          currentValue: { type: Type.NUMBER },
          latestNavShown: { type: Type.NUMBER },
          returnsPercent: { type: Type.NUMBER },
          purchaseDate: { type: Type.STRING },
          isSip: { type: Type.BOOLEAN },
          monthlySipAmount: { type: Type.NUMBER },
          folioNumber: { type: Type.STRING },
          confidence: { type: Type.STRING },
          notes: { type: Type.STRING },
        },
        required: ['rawSchemeName', 'planType', 'confidence'],
      },
    },
  },
  required: ['sourceDetected', 'holdings'],
};

async function parseImportBatch(
  ai: GoogleGenAI,
  files: MfImportFileInput[],
  rawText?: string
): Promise<GeminiMfParsePayload> {
  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = files.map(
    (f) => ({
      inlineData: {
        mimeType: f.mimeType || 'image/png',
        data: f.data,
      },
    })
  );

  parts.push({
    text: `Extract every Indian Mutual Fund holding and overall portfolio totals from the attached broker portfolio screenshots, CAMS/KFintech CAS PDF statement, or pasted statement text.
${rawText ? `\nPasted CAS/Statement Text:\n${rawText.slice(0, 20000)}\n` : ''}
${MF_IMPORT_PROMPT_RULES}`,
  });

  let lastErr: unknown = null;
  for (const candidate of GEMINI_MODEL_CASCADE) {
    try {
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: MF_IMPORT_SCHEMA,
        },
      });
      return safeParseJsonObject<GeminiMfParsePayload>(response.text) ?? { holdings: [] };
    } catch (err) {
      lastErr = err;
      if (!isQuotaError(err)) {
        throw err;
      }
    }
  }

  if (isQuotaError(lastErr)) {
    throw new Error(
      'Gemini free-tier daily quota (20 req/day) was reached while scanning this screenshot/PDF. Use the Zerodha Coin / Kite CSV upload tab (uses 0 AI quota), or add a billing-enabled Gemini API key in Settings > Secrets.'
    );
  }
  throw lastErr instanceof Error ? lastErr : new Error('Unable to parse mutual fund statement.');
}

function normalizeSchemeQueryName(rawName: string): string {
  return rawName
    .replace(/\([^)]*\)/g, ' ')
    .replace(
      /\b(direct|regular|plan|growth|option|opt|idcw|dividend|payout|reinvestment|dir|reg)\b/gi,
      ' '
    )
    .replace(/\bPPFAS\b/gi, 'Parag Parikh')
    .replace(/\bICICI\s+Pru\b/gi, 'ICICI Prudential')
    .replace(/\bABSL\b/gi, 'Aditya Birla Sun Life')
    .replace(/\bAxis\s+Bluechip\b/gi, 'Axis Large Cap')
    .replace(/\bHDFC\s+Mid[-\s]*Cap\s+Opportunities\b/gi, 'HDFC Mid Cap')
    .replace(/\bMirae\s+Asset\s+Emerging\s+Bluechip\b/gi, 'Mirae Asset Large & Midcap')
    .replace(/\bKotak\s+Standard\s+Multicap\b/gi, 'Kotak Flexi Cap')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreTokenSimilarity(targetName: string, candidateName: string): number {
  const stopWords = new Set([
    'fund',
    'mutual',
    'scheme',
    'plan',
    'direct',
    'regular',
    'growth',
    'option',
    'india',
    'the',
    'of',
    'and',
  ]);
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stopWords.has(t));

  const targetTokens = new Set(tokenize(targetName));
  const candTokens = new Set(tokenize(candidateName));
  if (targetTokens.size === 0 || candTokens.size === 0) return 0;

  let overlap = 0;
  for (const t of targetTokens) {
    if (candTokens.has(t)) overlap += 1;
  }
  return overlap / Math.max(targetTokens.size, 1);
}

export async function resolveAmfiMatch(
  rawName: string,
  preferredPlan: 'Direct' | 'Regular',
  preferredOption: 'Growth' | 'IDCW',
  targetNavHint?: number,
  strictPlan = false
) {
  const cleaned = normalizeSchemeQueryName(rawName);
  const words = cleaned.split(' ').filter(Boolean);
  const queries = Array.from(
    new Set(
      [
        cleaned,
        cleaned.replace(/\s*&\s*/g, ' and '),
        words.slice(0, 4).join(' '),
        words.slice(0, 3).join(' '),
      ].filter((q) => q.length >= 3)
    )
  );

  const candidateMap = new Map<
    string,
    { item: Awaited<ReturnType<typeof searchMutualFunds>>[number]; score: number }
  >();

  for (const q of queries) {
    const results = await searchMutualFunds(q);
    if (results.length === 0) continue;

    const wantsBonus = /\bbonus\b/i.test(rawName);
    for (const r of results) {
      const sim = scoreTokenSimilarity(cleaned, r.schemeName);
      const isBonus = /\bbonus\b/i.test(r.schemeName);
      const hasGrowthWord = /\bgrowth\b/i.test(r.schemeName);
      const optBonus =
        r.optionType === preferredOption
          ? preferredOption === 'Growth' && isBonus && !wantsBonus
            ? -0.45
            : preferredOption === 'Growth' && hasGrowthWord
            ? 0.45
            : 0.3
          : -0.45;
      const planBonus = r.planType === preferredPlan ? 0.25 : 0;
      const totalScore = sim + optBonus + planBonus;

      const existing = candidateMap.get(r.schemeCode);
      if (!existing || totalScore > existing.score) {
        candidateMap.set(r.schemeCode, { item: r, score: totalScore });
      }
    }

    // Stop querying shorter prefixes once we already have strong exact matches
    const bestSoFar = Math.max(0, ...Array.from(candidateMap.values()).map((c) => c.score));
    if (bestSoFar >= 1.2) break;
  }

  const ranked = Array.from(candidateMap.values())
    .sort((a, b) => b.score - a.score)
    .map((c) => c.item);

  if (ranked.length > 0) {
    const preferredPool = strictPlan ? ranked.filter((r) => r.planType === preferredPlan) : [];
    const candidatePool = preferredPool.length > 0 ? preferredPool : ranked;

    const topPool: typeof ranked = [];
    const topPreferred = candidatePool.find(
      (r) => r.planType === preferredPlan && r.optionType === preferredOption
    );
    if (topPreferred) topPool.push(topPreferred);
    for (const cand of candidatePool) {
      if (topPool.length >= (targetNavHint && targetNavHint > 0 ? 4 : 1)) break;
      if (!topPool.some((p) => p.schemeCode === cand.schemeCode)) {
        topPool.push(cand);
      }
    }

    const fetchedCandidates = await Promise.all(
      topPool.map(async (cand) => ({
        cand,
        series: await fetchMfSchemeSeries(cand.schemeCode),
      }))
    );

    const validFetched = fetchedCandidates
      .map(({ cand, series }) => {
        const latestNav =
          series && series.points.length > 0 ? series.points[series.points.length - 1].nav : null;
        const sim = scoreTokenSimilarity(cleaned, series?.schemeName || cand.schemeName);
        const navDiffPct =
          targetNavHint && targetNavHint > 0 && latestNav && latestNav > 0
            ? Math.abs(latestNav - targetNavHint) / targetNavHint
            : null;
        return { cand, series, latestNav, sim, navDiffPct };
      })
      .filter((x) => x.series !== null);

    let chosen = validFetched[0] || null;
    if (targetNavHint && targetNavHint > 0 && validFetched.length > 1) {
      const navMatches = validFetched
        .filter((x) => x.navDiffPct !== null && x.navDiffPct <= 0.12 && x.sim >= 0.45)
        .sort((a, b) => (a.navDiffPct ?? 999) - (b.navDiffPct ?? 999));
      if (navMatches.length > 0) {
        chosen = navMatches[0];
      }
    }

    if (chosen && chosen.series) {
      return {
        schemeCode: chosen.cand.schemeCode,
        schemeName: chosen.series.schemeName,
        fundHouse: chosen.series.fundHouse || 'Indian Mutual Fund',
        category: chosen.series.category || 'Flexi Cap',
        planType: chosen.series.planType,
        optionType: chosen.series.optionType,
        latestNav: chosen.latestNav,
        verified: true,
      };
    }

    const fallbackCand = ranked[0];
    return {
      schemeCode: fallbackCand.schemeCode,
      schemeName: fallbackCand.schemeName,
      fundHouse: 'Indian Mutual Fund',
      category: 'Flexi Cap',
      planType: fallbackCand.planType,
      optionType: fallbackCand.optionType,
      latestNav: null,
      verified: false,
    };
  }

  return {
    schemeCode: '122639',
    schemeName: rawName.trim() || 'Unmatched Mutual Fund Scheme',
    fundHouse: 'Indian Mutual Fund',
    category: 'Flexi Cap',
    planType: preferredPlan,
    optionType: preferredOption,
    latestNav: null,
    verified: false,
  };
}

export async function parseMutualFundImport(params: {
  files: MfImportFileInput[];
  rawText?: string;
}): Promise<MutualFundImportParseResponse> {
  const ai = createGeminiClient();
  const batches: MfImportFileInput[][] = [];

  if (params.files.length > 0) {
    for (let i = 0; i < params.files.length; i += 5) {
      batches.push(params.files.slice(i, i + 5));
    }
  } else {
    batches.push([]);
  }

  const batchResults = await Promise.all(
    batches.map((b, idx) => parseImportBatch(ai, b, idx === 0 ? params.rawText : undefined))
  );

  const sources = Array.from(
    new Set(batchResults.map((r) => r.sourceDetected).filter((s): s is string => Boolean(s)))
  );
  const sourceLabel = sources.join(' / ') || 'Mutual Fund Statement / Screenshot';
  const brokerDefaultsDirect =
    DIRECT_DEFAULT_BROKERS.test(sourceLabel) || DIRECT_DEFAULT_BROKERS.test(params.rawText || '');
  const brokerDefaultsRegular =
    REGULAR_DEFAULT_BROKERS.test(sourceLabel) ||
    REGULAR_DEFAULT_BROKERS.test(params.rawText || '');

  const warnings = Array.from(
    new Set(batchResults.flatMap((r) => (Array.isArray(r.warnings) ? r.warnings : [])))
  );
  const rows = batchResults.flatMap((r) => (Array.isArray(r.holdings) ? r.holdings : []));

  const resolvedRows: ParsedMutualFundImportRow[] = await Promise.all(
    rows
      .filter(
        (r) =>
          Number(r.units) > 0 || Number(r.investedAmount) > 0 || Number(r.currentValue) > 0
      )
      .map(async (row, idx) => {
        const hasExplicitRegular = /\b(regular|reg|arn-)\b/i.test(
          `${row.planType || ''} ${row.rawSchemeName || ''}`
        );
        const hasExplicitDirect = /\b(direct|dir)\b/i.test(
          `${row.planType || ''} ${row.rawSchemeName || ''}`
        );

        const prefPlan: 'Direct' | 'Regular' = hasExplicitRegular
          ? 'Regular'
          : hasExplicitDirect
          ? 'Direct'
          : brokerDefaultsRegular
          ? 'Regular'
          : brokerDefaultsDirect
          ? 'Direct'
          : 'Direct';

        const prefOpt: 'Growth' | 'IDCW' = /idcw|dividend/i.test(
          `${row.optionType || ''} ${row.rawSchemeName || ''}`
        )
          ? 'IDCW'
          : 'Growth';

        const extUnits = Number(row.units) > 0 ? Number(row.units) : 0;
        const extInvested = Number(row.investedAmount) > 0 ? Number(row.investedAmount) : 0;
        const extCurrent = Number(row.currentValue) > 0 ? Number(row.currentValue) : 0;
        const extLatestNav = Number(row.latestNavShown) > 0 ? Number(row.latestNavShown) : 0;

        const targetNavHint =
          extLatestNav > 0
            ? extLatestNav
            : extUnits > 0 && extCurrent > 0
            ? extCurrent / extUnits
            : undefined;

        const match = await resolveAmfiMatch(
          row.rawSchemeName,
          prefPlan,
          prefOpt,
          targetNavHint,
          hasExplicitRegular || hasExplicitDirect
        );

        const liveNav = match.latestNav && match.latestNav > 0 ? match.latestNav : 0;
        let units = extUnits;
        let reconciledNote = '';

        // Preserve explicit units printed in CAS PDF / broker statements so live AMFI NAV always computes actual current value.
        // Only estimate units from screenshot currentValue ÷ liveNav when units were omitted in summary screenshots.
        if (units <= 0 && extCurrent > 0 && liveNav > 0) {
          units = extCurrent / liveNav;
          reconciledNote = `Estimated units from screenshot current value ₹${extCurrent.toFixed(0)} ÷ live NAV ₹${liveNav.toFixed(2)}.`;
        } else if (units <= 0 && extInvested > 0) {
          const fallbackNav =
            Number(row.avgNav) > 0 ? Number(row.avgNav) : liveNav > 0 ? liveNav : 50;
          units = extInvested / fallbackNav;
        }

        units = Number(Math.max(0.0001, units).toFixed(4));

        let avgNav: number;
        if (extUnits > 0 && Number(row.avgNav) > 0) {
          avgNav = Number(row.avgNav);
        } else if (extInvested > 0 && units > 0) {
          avgNav = extInvested / units;
        } else if (Number(row.avgNav) > 0) {
          avgNav = Number(row.avgNav);
        } else {
          avgNav = liveNav > 0 ? liveNav : 50;
        }
        avgNav = Number(Math.max(0.0001, avgNav).toFixed(4));

        const purchaseDate =
          row.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(row.purchaseDate)
            ? row.purchaseDate
            : new Date(Date.now() - 420 * 86400000).toISOString().slice(0, 10);

        const conf =
          row.confidence === 'high' || row.confidence === 'medium' || row.confidence === 'low'
            ? row.confidence
            : 'medium';

        return {
          tempId: `mf_imp_${Date.now()}_${idx}`,
          rawSchemeName: row.rawSchemeName,
          resolvedSchemeCode: match.schemeCode,
          resolvedSchemeName: match.schemeName,
          fundHouse: match.fundHouse,
          category: match.category,
          planType: match.planType,
          optionType: match.optionType,
          units,
          avgNav,
          purchaseDate,
          isSip: Boolean(row.isSip),
          monthlySipAmount: Number(row.monthlySipAmount) > 0 ? Number(row.monthlySipAmount) : 0,
          folioNumber: (row.folioNumber || '').slice(0, 40),
          latestNav: match.latestNav,
          verified: match.verified,
          confidence: match.verified ? conf : 'low',
          notes: [row.notes || '', reconciledNote].filter(Boolean).join(' ').trim(),
          screenshotInvestedAmount: extInvested > 0 ? Number(extInvested.toFixed(2)) : undefined,
          screenshotCurrentValue: extCurrent > 0 ? Number(extCurrent.toFixed(2)) : undefined,
        };
      })
  );

  // Deduplicate exact scheme + folio + units rows across overlapping screenshots
  const seen = new Set<string>();
  const deduped: ParsedMutualFundImportRow[] = [];
  for (const r of resolvedRows) {
    const key = `${r.resolvedSchemeCode}|${r.folioNumber}|${r.units.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(r);
  }

  // Validate extracted rows against portfolio header totals if present
  const reportedTotals = batchResults
    .map((r) => r.portfolioTotals)
    .find((t) => t && (Number(t.totalCurrent) > 0 || Number(t.totalInvested) > 0));

  if (reportedTotals && deduped.length > 0) {
    const sumInvested = deduped.reduce((acc, r) => acc + r.units * r.avgNav, 0);
    const sumCurrent = deduped.reduce(
      (acc, r) => acc + r.units * (r.latestNav || r.avgNav),
      0
    );
    const headerCurrent = Number(reportedTotals.totalCurrent || 0);
    const headerInvested = Number(reportedTotals.totalInvested || 0);

    if (
      headerCurrent > 0 &&
      Math.abs(sumCurrent - headerCurrent) / headerCurrent > 0.03
    ) {
      warnings.push(
        `Parsed holdings value (₹${Math.round(sumCurrent).toLocaleString('en-IN')}) differs from screenshot header Current Value (₹${Math.round(headerCurrent).toLocaleString('en-IN')}) — check if all scrolled schemes were included.`
      );
    }
    if (
      headerInvested > 0 &&
      Math.abs(sumInvested - headerInvested) / headerInvested > 0.03
    ) {
      warnings.push(
        `Parsed invested capital (₹${Math.round(sumInvested).toLocaleString('en-IN')}) differs from screenshot header Invested (₹${Math.round(headerInvested).toLocaleString('en-IN')}) — check if all schemes are staged.`
      );
    }
  }

  return {
    sourceDetected: sourceLabel,
    holdings: deduped,
    warnings,
  };
}
