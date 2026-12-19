import { Type } from '@google/genai';
import {
  createGeminiClient,
  GEMINI_MODEL_CASCADE,
  safeParseJsonObject,
} from '../lib/gemini.ts';
import { INDIAN_STOCK_UNIVERSE } from '../indianMarketCatalog.ts';
import { searchIndianStocks } from '../marketService.ts';
import type {
  AlgoComparator,
  AlgoCompileResponse,
  AlgoIndicator,
  AlgoLogicOperator,
  AlgoRuleCondition,
  AlgoStrategyDraft,
  AlgoTimeframe,
} from '../../src/types/market.ts';

const VALID_INDICATORS: AlgoIndicator[] = [
  'RSI_14',
  'PRICE_VS_SMA50',
  'PRICE_VS_SMA200',
  'EMA20_VS_SMA50',
  'VOLUME_RATIO',
  'DAY_CHANGE_PCT',
  'SMA50_SLOPE_PCT',
];

const VALID_COMPARATORS: AlgoComparator[] = [
  'LT',
  'LTE',
  'GT',
  'GTE',
  'CROSS_ABOVE',
  'CROSS_BELOW',
];

const VALID_TIMEFRAMES: AlgoTimeframe[] = ['1d', '5d', '1mo', '6mo', '1y'];

const DEFAULT_BLUECHIPS = ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS'];

const ALGO_QUOTA_NOTICE =
  'Gemini API free-tier quota was reached. Compiled strategy rules deterministically from your prompt parameters.';

export function clampNum(v: number, min: number, max: number, decimals = 2): number {
  if (!Number.isFinite(v)) return min;
  const clamped = Math.max(min, Math.min(max, v));
  return Number(clamped.toFixed(decimals));
}

function isQuotaOrNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|RESOURCE_EXHAUSTED|quota|rate[-_\s]?limit|fetch failed/i.test(msg);
}

export function getIstDateString(tsMs = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(tsMs));
}

export function formatIstLabel(tsSec: number, range: AlgoTimeframe): string {
  const d = new Date(tsSec * 1000);
  if (range === '1d' || range === '5d') {
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: range === '1y' ? '2-digit' : undefined,
  });
}

export function formatRuleLabel(
  indicator: AlgoIndicator,
  comparator: AlgoComparator,
  threshold: number
): string {
  const compText: Record<AlgoComparator, string> = {
    LT: '<',
    LTE: '<=',
    GT: '>',
    GTE: '>=',
    CROSS_ABOVE: 'crosses above',
    CROSS_BELOW: 'crosses below',
  };

  switch (indicator) {
    case 'RSI_14':
      return `RSI(14) ${compText[comparator]} ${threshold}`;
    case 'PRICE_VS_SMA50':
      return threshold === 0
        ? `Price ${compText[comparator]} SMA(50)`
        : `Price vs SMA(50) ${compText[comparator]} ${threshold}%`;
    case 'PRICE_VS_SMA200':
      return threshold === 0
        ? `Price ${compText[comparator]} SMA(200)`
        : `Price vs SMA(200) ${compText[comparator]} ${threshold}%`;
    case 'EMA20_VS_SMA50':
      return threshold === 0
        ? `EMA(20) ${compText[comparator]} SMA(50)`
        : `EMA(20) vs SMA(50) ${compText[comparator]} ${threshold}%`;
    case 'VOLUME_RATIO':
      return `Volume ${compText[comparator]} ${threshold}x 20D avg`;
    case 'DAY_CHANGE_PCT':
      return `Bar Change ${compText[comparator]} ${threshold}%`;
    case 'SMA50_SLOPE_PCT':
      return `SMA(50) 5-bar Slope ${compText[comparator]} ${threshold}%`;
    default:
      return `${indicator} ${compText[comparator]} ${threshold}`;
  }
}

async function resolvePromptSymbols(
  rawSymbols: string[],
  fullPrompt: string
): Promise<string[]> {
  const resolved = new Set<string>();

  const tryMatchCatalog = (token: string): string | null => {
    const clean = token.trim().toUpperCase().replace(/[^A-Z0-9.&-]/g, '');
    if (!clean) return null;
    const bare = clean.replace(/\.(NS|BO)$/, '');
    const hit = INDIAN_STOCK_UNIVERSE.find(
      (s) =>
        s.symbol.toUpperCase() === clean ||
        s.ticker.toUpperCase() === bare ||
        s.aliases?.some((a) => a.toUpperCase() === bare || a.toUpperCase() === clean)
    );
    if (hit) return hit.symbol;
    if (clean.endsWith('.NS') || clean.endsWith('.BO')) return clean;
    return null;
  };

  for (const sym of rawSymbols) {
    const matched = tryMatchCatalog(sym);
    if (matched) {
      resolved.add(matched);
      continue;
    }
    const found = await searchIndianStocks(sym).catch(() => []);
    if (found[0]) {
      resolved.add(found[0].symbol);
    }
  }

  // Scan full prompt text for any Indian catalog ticker/name mentioned directly
  if (resolved.size === 0) {
    const upperPrompt = fullPrompt.toUpperCase();
    for (const stock of INDIAN_STOCK_UNIVERSE) {
      const tickerRegex = new RegExp(`\\b${stock.ticker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (
        tickerRegex.test(upperPrompt) ||
        upperPrompt.includes(stock.name.toUpperCase()) ||
        stock.aliases?.some((a) => upperPrompt.includes(a.toUpperCase()))
      ) {
        resolved.add(stock.symbol);
        if (resolved.size >= 6) break;
      }
    }
  }

  if (resolved.size === 0) {
    for (const sym of DEFAULT_BLUECHIPS) {
      resolved.add(sym);
    }
  }

  return Array.from(resolved).slice(0, 10);
}

function normalizeConditions(
  raw: Array<Partial<AlgoRuleCondition>> | undefined,
  prefix: string,
  fallbackIfEmpty: AlgoRuleCondition[]
): AlgoRuleCondition[] {
  const list = Array.isArray(raw) ? raw : [];
  const cleaned: AlgoRuleCondition[] = [];

  list.slice(0, 6).forEach((item, idx) => {
    const indicator = VALID_INDICATORS.includes(item.indicator as AlgoIndicator)
      ? (item.indicator as AlgoIndicator)
      : 'RSI_14';
    const comparator = VALID_COMPARATORS.includes(item.comparator as AlgoComparator)
      ? (item.comparator as AlgoComparator)
      : 'LT';
    const threshold = clampNum(Number(item.threshold ?? 0), -1000, 1000, 2);
    cleaned.push({
      id: `${prefix}_${idx + 1}`,
      indicator,
      comparator,
      threshold,
      label: formatRuleLabel(indicator, comparator, threshold),
    });
  });

  if (cleaned.length === 0) {
    return fallbackIfEmpty;
  }
  return cleaned;
}

export function normalizeStrategyDraft(
  draft: Partial<AlgoStrategyDraft>,
  prompt: string,
  resolvedSymbols: string[]
): AlgoStrategyDraft {
  const timeframe: AlgoTimeframe = VALID_TIMEFRAMES.includes(draft.timeframe as AlgoTimeframe)
    ? (draft.timeframe as AlgoTimeframe)
    : '6mo';
  const logicOperator: AlgoLogicOperator = draft.logicOperator === 'OR' ? 'OR' : 'AND';

  const defaultEntry: AlgoRuleCondition[] = [
    {
      id: 'entry_1',
      indicator: 'RSI_14',
      comparator: 'LT',
      threshold: 40,
      label: formatRuleLabel('RSI_14', 'LT', 40),
    },
  ];
  const defaultExit: AlgoRuleCondition[] = [
    {
      id: 'exit_1',
      indicator: 'RSI_14',
      comparator: 'GT',
      threshold: 70,
      label: formatRuleLabel('RSI_14', 'GT', 70),
    },
  ];

  const stopLossPct = clampNum(Number(draft.stopLossPct ?? 4), 0.5, 50, 2);
  const takeProfitPct = clampNum(
    Number(draft.takeProfitPct ?? Math.max(stopLossPct * 2, 8)),
    0.5,
    200,
    2
  );

  return {
    name: String(draft.name || 'Custom NSE Strategy').trim().slice(0, 100) || 'Custom NSE Strategy',
    prompt: prompt.trim().slice(0, 500),
    summary:
      String(
        draft.summary ||
          'Systematic Indian equity strategy with automated stop-loss and daily loss circuit-breaker.'
      )
        .trim()
        .slice(0, 300),
    symbols: resolvedSymbols.slice(0, 10),
    timeframe,
    logicOperator,
    entryConditions: normalizeConditions(draft.entryConditions, 'entry', defaultEntry),
    exitConditions: normalizeConditions(draft.exitConditions, 'exit', defaultExit),
    virtualCapital: clampNum(Number(draft.virtualCapital ?? 1000000), 10000, 100000000, 0),
    allocationPercent: clampNum(Number(draft.allocationPercent ?? 25), 5, 100, 1),
    stopLossPct,
    takeProfitPct,
    trailingStopPct: clampNum(Number(draft.trailingStopPct ?? 0), 0, 50, 2),
    maxOpenPositions: Math.round(clampNum(Number(draft.maxOpenPositions ?? 4), 1, 20, 0)),
    dailyLossCapPct: clampNum(Number(draft.dailyLossCapPct ?? 2.5), 0.5, 25, 2),
    slippageBps: clampNum(Number(draft.slippageBps ?? 10), 0, 100, 1),
  };
}

async function parsePromptDeterministic(prompt: string): Promise<AlgoStrategyDraft> {
  const lower = prompt.toLowerCase();
  const entryConditions: AlgoRuleCondition[] = [];
  const exitConditions: AlgoRuleCondition[] = [];

  // Extract RSI thresholds
  const rsiBuyMatch = lower.match(
    /rsi(?:\s*\(\s*14\s*\))?\s*(?:drops\s+below|below|under|<|<=)\s*(\d+(?:\.\d+)?)/i
  );
  const rsiSellMatch = lower.match(
    /(?:sell|exit).*?rsi(?:\s*\(\s*14\s*\))?\s*(?:above|over|>|>=)\s*(\d+(?:\.\d+)?)/i
  );

  if (rsiBuyMatch) {
    const val = clampNum(Number(rsiBuyMatch[1]), 10, 85, 1);
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'RSI_14',
      comparator: lower.includes('cross') ? 'CROSS_BELOW' : 'LT',
      threshold: val,
      label: formatRuleLabel('RSI_14', lower.includes('cross') ? 'CROSS_BELOW' : 'LT', val),
    });
  } else if (lower.includes('oversold') || lower.includes('mean reversion')) {
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'RSI_14',
      comparator: 'LT',
      threshold: 38,
      label: formatRuleLabel('RSI_14', 'LT', 38),
    });
  } else if (lower.includes('momentum')) {
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'RSI_14',
      comparator: 'GT',
      threshold: 55,
      label: formatRuleLabel('RSI_14', 'GT', 55),
    });
  }

  if (rsiSellMatch) {
    const val = clampNum(Number(rsiSellMatch[1]), 20, 95, 1);
    exitConditions.push({
      id: `exit_${exitConditions.length + 1}`,
      indicator: 'RSI_14',
      comparator: 'GT',
      threshold: val,
      label: formatRuleLabel('RSI_14', 'GT', val),
    });
  } else if (lower.includes('overbought')) {
    exitConditions.push({
      id: `exit_${exitConditions.length + 1}`,
      indicator: 'RSI_14',
      comparator: 'GT',
      threshold: 72,
      label: formatRuleLabel('RSI_14', 'GT', 72),
    });
  }

  // Moving averages & crossovers
  if (/golden\s*cross|ema\s*20.*sma\s*50|20.*ema.*50.*sma/i.test(prompt)) {
    const comp: AlgoComparator = lower.includes('cross') ? 'CROSS_ABOVE' : 'GT';
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'EMA20_VS_SMA50',
      comparator: comp,
      threshold: 0,
      label: formatRuleLabel('EMA20_VS_SMA50', comp, 0),
    });
  }
  if (/below\s*(?:the\s*)?200[\s-]*dma|below\s*sma\s*200/i.test(prompt)) {
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'PRICE_VS_SMA200',
      comparator: 'LT',
      threshold: 0,
      label: formatRuleLabel('PRICE_VS_SMA200', 'LT', 0),
    });
  } else if (/200[\s-]*dma|sma\s*200/i.test(prompt)) {
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'PRICE_VS_SMA200',
      comparator: 'GT',
      threshold: 0,
      label: formatRuleLabel('PRICE_VS_SMA200', 'GT', 0),
    });
  }
  if (/50[\s-]*dma|sma\s*50/i.test(prompt) && !/golden\s*cross|ema/i.test(prompt)) {
    const comp: AlgoComparator = lower.includes('below') ? 'LT' : 'GT';
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'PRICE_VS_SMA50',
      comparator: comp,
      threshold: 0,
      label: formatRuleLabel('PRICE_VS_SMA50', comp, 0),
    });
  }

  // Volume spike
  const volMatch = lower.match(/(\d+(?:\.\d+)?)\s*x\s*(?:avg|average)?\s*vol/i);
  if (volMatch || /volume\s*(?:spike|surge|shock|breakout)/i.test(prompt)) {
    const mult = volMatch ? clampNum(Number(volMatch[1]), 1.1, 10, 1) : 1.5;
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'VOLUME_RATIO',
      comparator: 'GT',
      threshold: mult,
      label: formatRuleLabel('VOLUME_RATIO', 'GT', mult),
    });
  }

  // Dip buy
  const dipMatch = lower.match(/(?:dip|drop|fall|down)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*%/i);
  if (dipMatch) {
    const pct = -Math.abs(clampNum(Number(dipMatch[1]), 0.5, 15, 1));
    entryConditions.push({
      id: `entry_${entryConditions.length + 1}`,
      indicator: 'DAY_CHANGE_PCT',
      comparator: 'LTE',
      threshold: pct,
      label: formatRuleLabel('DAY_CHANGE_PCT', 'LTE', pct),
    });
  }

  if (entryConditions.length === 0) {
    entryConditions.push({
      id: 'entry_1',
      indicator: 'PRICE_VS_SMA50',
      comparator: 'GT',
      threshold: 0,
      label: formatRuleLabel('PRICE_VS_SMA50', 'GT', 0),
    });
    entryConditions.push({
      id: 'entry_2',
      indicator: 'RSI_14',
      comparator: 'LT',
      threshold: 55,
      label: formatRuleLabel('RSI_14', 'LT', 55),
    });
  }

  if (exitConditions.length === 0) {
    exitConditions.push({
      id: 'exit_1',
      indicator: 'RSI_14',
      comparator: 'GT',
      threshold: 72,
      label: formatRuleLabel('RSI_14', 'GT', 72),
    });
  }

  // Risk guardrails extraction
  const slMatch = lower.match(/(?:stop[\s-]*loss|sl)\s*(?:of|at|:)?\s*(\d+(?:\.\d+)?)\s*%/i);
  const tpMatch = lower.match(
    /(?:target|take[\s-]*profit|tp)\s*(?:of|at|:)?\s*(\d+(?:\.\d+)?)\s*%/i
  );
  const trailMatch = lower.match(/trailing\s*(?:stop|sl)?\s*(?:of|at|:)?\s*(\d+(?:\.\d+)?)\s*%/i);
  const dailyCapMatch = lower.match(
    /daily\s*(?:loss\s*)?(?:cap|limit)\s*(?:of|at|:)?\s*(\d+(?:\.\d+)?)\s*%/i
  );

  const stopLossPct = slMatch ? clampNum(Number(slMatch[1]), 0.5, 30, 2) : 4;
  const takeProfitPct = tpMatch ? clampNum(Number(tpMatch[1]), 1, 100, 2) : 10;
  const trailingStopPct = trailMatch ? clampNum(Number(trailMatch[1]), 0.5, 30, 2) : 0;
  const dailyLossCapPct = dailyCapMatch ? clampNum(Number(dailyCapMatch[1]), 0.5, 15, 2) : 2.5;

  let timeframe: AlgoTimeframe = '6mo';
  if (/\b1\s*y(?:ear|r)?\b/i.test(prompt)) timeframe = '1y';
  else if (/\b1\s*m(?:onth|o)?\b/i.test(prompt)) timeframe = '1mo';
  else if (/\b5\s*d(?:ay)?\b/i.test(prompt)) timeframe = '5d';
  else if (/\b1\s*d(?:ay)?\b|intraday/i.test(prompt)) timeframe = '1d';

  const resolvedSymbols = await resolvePromptSymbols([], prompt);
  const tickerList = resolvedSymbols
    .map((s) => s.replace(/\.(NS|BO)$/, ''))
    .slice(0, 3)
    .join(', ');
  const styleTag =
    lower.includes('momentum') || lower.includes('breakout')
      ? 'Momentum Breakout'
      : lower.includes('dip') || lower.includes('oversold') || lower.includes('reversion')
        ? 'Mean Reversion'
        : 'Systematic Swing';

  return normalizeStrategyDraft(
    {
      name: `${tickerList} ${styleTag}`.slice(0, 100),
      summary: `Entry on ${entryConditions
        .map((c) => c.label)
        .join(` ${lower.includes(' or ') ? 'OR' : 'AND'} `)} with ${stopLossPct}% stop-loss, ${takeProfitPct}% target, and ${dailyLossCapPct}% daily loss cap.`,
      timeframe,
      logicOperator: lower.includes(' or ') ? 'OR' : 'AND',
      entryConditions,
      exitConditions,
      virtualCapital: 1000000,
      allocationPercent: Math.round(100 / Math.min(Math.max(resolvedSymbols.length, 2), 5)),
      stopLossPct,
      takeProfitPct,
      trailingStopPct,
      maxOpenPositions: Math.min(Math.max(resolvedSymbols.length, 2), 5),
      dailyLossCapPct,
      slippageBps: 10,
    },
    prompt,
    resolvedSymbols
  );
}

export async function compileAlgoStrategyFromPrompt(
  prompt: string
): Promise<AlgoCompileResponse> {
  const cleanPrompt = prompt.trim();
  if (cleanPrompt.length < 6) {
    throw new Error('Describe your algorithmic trading rules in at least a few words.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const fallback = await parsePromptDeterministic(cleanPrompt);
    return {
      strategy: fallback,
      analysisSource: 'fallback_engine',
      quotaNotice:
        'GEMINI_API_KEY is not configured; compiled rules using the deterministic rule parser.',
      generatedAt: new Date().toISOString(),
    };
  }

  const ai = createGeminiClient();

  const conditionSchema = {
    type: Type.OBJECT,
    properties: {
      indicator: {
        type: Type.STRING,
        description:
          'One of: RSI_14, PRICE_VS_SMA50, PRICE_VS_SMA200, EMA20_VS_SMA50, VOLUME_RATIO, DAY_CHANGE_PCT, SMA50_SLOPE_PCT',
      },
      comparator: {
        type: Type.STRING,
        description: 'One of: LT, LTE, GT, GTE, CROSS_ABOVE, CROSS_BELOW',
      },
      threshold: {
        type: Type.NUMBER,
        description:
          'Numeric threshold: e.g. 35 for RSI_14 < 35, 0 for PRICE_VS_SMA200 > 0, 1.5 for VOLUME_RATIO > 1.5, -2 for DAY_CHANGE_PCT <= -2',
      },
    },
    required: ['indicator', 'comparator', 'threshold'],
  };

  const schema = {
    type: Type.OBJECT,
    properties: {
      name: { type: Type.STRING, description: 'Concise strategy name (under 60 chars)' },
      summary: {
        type: Type.STRING,
        description: 'Clear 1-sentence strategy thesis and risk summary',
      },
      symbols: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description:
          'NSE/BSE symbols (e.g. RELIANCE.NS, TCS.NS). Default 3-5 liquid Nifty stocks if none named.',
      },
      timeframe: {
        type: Type.STRING,
        description: 'Backtest lookback range: one of 1d, 5d, 1mo, 6mo, 1y',
      },
      logicOperator: {
        type: Type.STRING,
        description: 'AND if all entryConditions must trigger together, OR if any suffices.',
      },
      entryConditions: {
        type: Type.ARRAY,
        items: conditionSchema,
      },
      exitConditions: {
        type: Type.ARRAY,
        items: conditionSchema,
      },
      virtualCapital: { type: Type.NUMBER, description: 'Initial INR capital (e.g. 1000000)' },
      allocationPercent: { type: Type.NUMBER, description: 'Capital % per trade (5 to 100)' },
      stopLossPct: { type: Type.NUMBER, description: 'Hard stop-loss % (0.5 to 25)' },
      takeProfitPct: { type: Type.NUMBER, description: 'Target profit % (1 to 100)' },
      trailingStopPct: {
        type: Type.NUMBER,
        description: 'Optional trailing stop % (0 if disabled)',
      },
      maxOpenPositions: { type: Type.NUMBER, description: 'Max concurrent positions (1 to 10)' },
      dailyLossCapPct: {
        type: Type.NUMBER,
        description: 'Daily loss circuit-breaker % (0.5 to 15)',
      },
    },
    required: [
      'name',
      'summary',
      'symbols',
      'timeframe',
      'logicOperator',
      'entryConditions',
      'exitConditions',
      'virtualCapital',
      'allocationPercent',
      'stopLossPct',
      'takeProfitPct',
      'trailingStopPct',
      'maxOpenPositions',
      'dailyLossCapPct',
    ],
  };

  const systemInstruction = `You are Stoxify's quantitative algorithmic strategy compiler for Indian NSE/BSE equities.
Convert the user's natural-language trading prompt into structured technical rule predicates and risk guardrails.
Valid indicators:
- RSI_14 (0..100, e.g. < 35 oversold, > 70 overbought)
- PRICE_VS_SMA50 (% diff vs 50-DMA; threshold 0 means Price above/below SMA50)
- PRICE_VS_SMA200 (% diff vs 200-DMA; threshold 0 means Price above/below SMA200)
- EMA20_VS_SMA50 (% diff between EMA20 and SMA50; CROSS_ABOVE 0 means Golden Crossover)
- VOLUME_RATIO (bar volume / 20-bar avg volume; e.g. > 1.5 means 1.5x volume surge)
- DAY_CHANGE_PCT (single-bar % change; e.g. <= -2 means 2% dip)
- SMA50_SLOPE_PCT (5-bar slope % of SMA50)
Valid comparators: LT, LTE, GT, GTE, CROSS_ABOVE, CROSS_BELOW.
Keep stopLossPct (default 4), takeProfitPct (default 10), and dailyLossCapPct (default 2.5) prudent unless specified.`;

  try {
    let rawDraft: Partial<AlgoStrategyDraft> | null = null;
    let lastErr: unknown = null;
    for (const candidate of GEMINI_MODEL_CASCADE) {
      try {
        const response = await ai.models.generateContent({
          model: candidate.model,
          contents: `Compile this Indian stock trading strategy:\n"${cleanPrompt}"`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: schema,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          },
        });
        rawDraft = safeParseJsonObject<Partial<AlgoStrategyDraft>>(response.text) ?? {};
        break;
      } catch (err) {
        lastErr = err;
        if (!isQuotaOrNetworkError(err)) {
          throw err;
        }
      }
    }

    if (!rawDraft) {
      throw lastErr ?? new Error('Unable to compile strategy with Gemini.');
    }

    const resolvedSymbols = await resolvePromptSymbols(
      Array.isArray(rawDraft.symbols) ? rawDraft.symbols : [],
      cleanPrompt
    );
    const normalized = normalizeStrategyDraft(rawDraft, cleanPrompt, resolvedSymbols);

    return {
      strategy: normalized,
      analysisSource: 'gemini',
      generatedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (isQuotaOrNetworkError(err)) {
      const fallback = await parsePromptDeterministic(cleanPrompt);
      return {
        strategy: fallback,
        analysisSource: 'fallback_engine',
        quotaNotice: ALGO_QUOTA_NOTICE,
        generatedAt: new Date().toISOString(),
      };
    }
    const fallback = await parsePromptDeterministic(cleanPrompt);
    return {
      strategy: fallback,
      analysisSource: 'fallback_engine',
      quotaNotice:
        'AI rule compiler fallback active; structured rules compiled deterministically.',
      generatedAt: new Date().toISOString(),
    };
  }
}
