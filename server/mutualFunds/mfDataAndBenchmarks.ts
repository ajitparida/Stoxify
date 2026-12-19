import type {
  MfOptionType,
  MfPlanType,
  MfSearchResult,
} from '../../src/types/market.ts';
import { YAHOO_HEADERS, YAHOO_HOSTS } from '../lib/yahoo.ts';

interface MfApiSearchEntry {
  schemeCode: number | string;
  schemeName: string;
}

interface MfApiNavRaw {
  date: string; // DD-MM-YYYY
  nav: string;
}

interface MfApiSchemeResponse {
  meta?: {
    fund_house?: string;
    scheme_type?: string;
    scheme_category?: string;
    scheme_code?: number | string;
    scheme_name?: string;
    isin_growth?: string | null;
  };
  data?: MfApiNavRaw[];
  status?: string;
}

export interface ParsedSchemeSeries {
  schemeCode: string;
  schemeName: string;
  fundHouse: string;
  category: string;
  planType: MfPlanType;
  optionType: MfOptionType;
  points: Array<{ date: string; timestamp: number; nav: number }>;
}

export interface BenchmarkSeries {
  symbol: string;
  name: string;
  points: Array<{ date: string; timestamp: number; close: number }>;
}

export interface CategoryPeerEntry {
  schemeCode: string;
  label: string;
}

const MFAPI_BASE = 'https://api.mfapi.in';

const schemeCache = new Map<string, { expiresAt: number; data: ParsedSchemeSeries }>();
const searchCache = new Map<string, { expiresAt: number; data: MfSearchResult[] }>();
const benchmarkCache = new Map<string, { expiresAt: number; data: BenchmarkSeries }>();

export const CATEGORY_PEERS: Record<string, CategoryPeerEntry[]> = {
  'Flexi Cap': [
    { schemeCode: '122639', label: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth' },
    { schemeCode: '118955', label: 'HDFC Flexi Cap Fund - Direct Plan - Growth Option' },
  ],
  'Large Cap': [
    { schemeCode: '120586', label: 'ICICI Prudential Large Cap Fund - Direct Plan - Growth' },
    { schemeCode: '120716', label: 'UTI Nifty 50 Index Fund - Direct Plan - Growth' },
  ],
  'Large & Mid Cap': [
    { schemeCode: '118834', label: 'Mirae Asset Large & Midcap Fund - Direct Plan - Growth' },
    { schemeCode: '130498', label: 'HDFC Large & Mid Cap Fund - Direct Plan - Growth Option' },
  ],
  'Mid Cap': [
    { schemeCode: '118989', label: 'HDFC Mid Cap Fund - Direct Plan - Growth Option' },
    { schemeCode: '147622', label: 'Motilal Oswal Nifty Midcap 150 Index Fund - Direct Plan - Growth' },
  ],
  'Small Cap': [
    { schemeCode: '118778', label: 'Nippon India Small Cap Fund - Direct Plan - Growth Option' },
    { schemeCode: '125497', label: 'SBI SMALL CAP FUND - Direct Plan - Growth' },
  ],
  ELSS: [
    { schemeCode: '135781', label: 'Mirae Asset ELSS Tax Saver Fund - Direct Plan - Growth' },
    { schemeCode: '120847', label: 'Quant ELSS Tax Saver Fund - Direct Plan - Growth Option' },
  ],
  'Index / ETF': [
    { schemeCode: '120716', label: 'UTI Nifty 50 Index Fund - Direct Plan - Growth' },
    { schemeCode: '147622', label: 'Motilal Oswal Nifty Midcap 150 Index Fund - Direct Plan - Growth' },
  ],
  'Debt / Corporate Bond': [
    { schemeCode: '118987', label: 'HDFC Corporate Bond Fund - Direct Plan - Growth Option' },
  ],
};

function detectPlanType(name: string): MfPlanType {
  if (/\bregular\b/i.test(name)) return 'Regular';
  if (/\bdirect\b/i.test(name)) return 'Direct';
  return 'Regular';
}

function detectOptionType(name: string): MfOptionType {
  if (/\b(idcw|dividend|payout|reinvest)\b/i.test(name)) return 'IDCW';
  return 'Growth';
}

export function normalizeCategoryLabel(rawCategory: string, schemeName: string): string {
  const text = `${rawCategory} ${schemeName}`.toLowerCase();
  if (text.includes('elss') || text.includes('tax saver')) return 'ELSS';
  if (text.includes('flexi cap') || text.includes('multi cap') || text.includes('focused')) {
    return 'Flexi Cap';
  }
  if (text.includes('large & mid') || text.includes('large and mid')) return 'Large & Mid Cap';
  if (text.includes('small cap')) return 'Small Cap';
  if (text.includes('mid cap') || text.includes('midcap')) return 'Mid Cap';
  if (text.includes('index') || text.includes('nifty 50') || text.includes('sensex')) {
    return 'Index / ETF';
  }
  if (text.includes('large cap') || text.includes('bluechip')) return 'Large Cap';
  if (
    text.includes('debt') ||
    text.includes('corporate bond') ||
    text.includes('short duration') ||
    text.includes('liquid') ||
    text.includes('gilt') ||
    text.includes('money market')
  ) {
    return 'Debt / Corporate Bond';
  }
  if (text.includes('hybrid') || text.includes('balanced') || text.includes('advantage')) {
    return 'Hybrid / Balanced';
  }
  return rawCategory.replace(/^Equity Scheme\s*-\s*/i, '').trim() || 'Flexi Cap';
}

export function isDebtCategory(category: string): boolean {
  const c = category.toLowerCase();
  return (
    c.includes('debt') ||
    c.includes('bond') ||
    c.includes('liquid') ||
    c.includes('gilt') ||
    c.includes('money market')
  );
}

function parseDdMmYyyyToIso(raw: string): string | null {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(raw.trim());
  if (!match) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export async function searchMutualFunds(query: string): Promise<MfSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const res = await fetch(`${MFAPI_BASE}/mf/search?q=${encodeURIComponent(trimmed)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const rawList = (await res.json()) as MfApiSearchEntry[];
    const mapped: MfSearchResult[] = (Array.isArray(rawList) ? rawList : [])
      .filter((item) => item.schemeCode && item.schemeName)
      .map((item) => ({
        schemeCode: String(item.schemeCode),
        schemeName: item.schemeName.trim(),
        planType: detectPlanType(item.schemeName),
        optionType: detectOptionType(item.schemeName),
      }))
      .sort((a, b) => {
        if (a.optionType !== b.optionType) return a.optionType === 'Growth' ? -1 : 1;
        const aBonus = /\bbonus\b/i.test(a.schemeName) ? 1 : 0;
        const bBonus = /\bbonus\b/i.test(b.schemeName) ? 1 : 0;
        if (aBonus !== bBonus) return aBonus - bBonus;
        const aGrowth = /\bgrowth\b/i.test(a.schemeName) ? 1 : 0;
        const bGrowth = /\bgrowth\b/i.test(b.schemeName) ? 1 : 0;
        if (aGrowth !== bGrowth) return bGrowth - aGrowth;
        if (a.planType !== b.planType) return a.planType === 'Direct' ? -1 : 1;
        return a.schemeName.length - b.schemeName.length;
      })
      .slice(0, 25);

    searchCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60 * 1000, data: mapped });
    return mapped;
  } catch {
    return [];
  }
}

export async function fetchMfSchemeSeries(schemeCode: string): Promise<ParsedSchemeSeries | null> {
  const cleanCode = schemeCode.replace(/[^0-9]/g, '');
  if (!cleanCode) return null;

  const cached = schemeCache.get(cleanCode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${MFAPI_BASE}/mf/${cleanCode}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        if (res.status === 404) return null;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        return null;
      }
      const payload = (await res.json()) as MfApiSchemeResponse;
      const meta = payload.meta ?? {};
      const rawData = Array.isArray(payload.data) ? payload.data : [];
      if (rawData.length === 0) return null;

      const points: Array<{ date: string; timestamp: number; nav: number }> = [];
      for (const row of rawData) {
        const iso = parseDdMmYyyyToIso(row.date);
        const nav = Number(row.nav);
        if (!iso || !Number.isFinite(nav) || nav <= 0) continue;
        const ts = Date.parse(`${iso}T00:00:00Z`);
        if (!Number.isFinite(ts)) continue;
        points.push({ date: iso, timestamp: ts, nav: Number(nav.toFixed(4)) });
      }

      points.sort((a, b) => a.timestamp - b.timestamp);
      if (points.length === 0) return null;

      const schemeName = meta.scheme_name || `Scheme ${cleanCode}`;
      const series: ParsedSchemeSeries = {
        schemeCode: cleanCode,
        schemeName,
        fundHouse: meta.fund_house || 'Indian Mutual Fund',
        category: normalizeCategoryLabel(meta.scheme_category || '', schemeName),
        planType: detectPlanType(schemeName),
        optionType: detectOptionType(schemeName),
        points,
      };

      schemeCache.set(cleanCode, { expiresAt: Date.now() + 6 * 60 * 60 * 1000, data: series });
      return series;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  return null;
}

interface TriBenchmarkSpec {
  cacheKey: string;
  amfiSchemeCode: string;
  terAddBackPct: number;
  name: string;
}

function getCategoryBenchmarkSpec(category: string): TriBenchmarkSpec | null {
  if (isDebtCategory(category)) return null;
  if (category === 'Large Cap' || category === 'Index / ETF') {
    return {
      cacheKey: 'TRI_NIFTY50',
      amfiSchemeCode: '120716',
      terAddBackPct: 0.18,
      name: 'NIFTY 50 TRI',
    };
  }
  if (category === 'Mid Cap') {
    return {
      cacheKey: 'TRI_MIDCAP150',
      amfiSchemeCode: '147622',
      terAddBackPct: 0.3,
      name: 'NIFTY Midcap 150 TRI',
    };
  }
  if (category === 'Small Cap') {
    return {
      cacheKey: 'TRI_SMALLCAP250',
      amfiSchemeCode: '147623',
      terAddBackPct: 0.36,
      name: 'NIFTY Smallcap 250 TRI',
    };
  }
  return {
    cacheKey: 'TRI_NIFTY500',
    amfiSchemeCode: '147625',
    terAddBackPct: 0.33,
    name: category === 'Hybrid / Balanced' ? 'NIFTY 500 TRI (Equity Benchmark)' : 'NIFTY 500 TRI',
  };
}

async function fetchYahooNiftyTriFallback(): Promise<BenchmarkSeries> {
  const cached = benchmarkCache.get('TRI_YAHOO_NSEI');
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url = `${YAHOO_HOSTS[0]}/v8/finance/chart/${encodeURIComponent('^NSEI')}?range=5y&interval=1d`;
    const res = await fetch(url, {
      headers: YAHOO_HEADERS,
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error('Yahoo benchmark unavailable');
    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }>;
      };
    };

    const result = json.chart?.result?.[0];
    const timestamps = result?.timestamp ?? [];
    const closes = result?.indicators?.quote?.[0]?.close ?? [];
    const rawPts: Array<{ date: string; timestamp: number; close: number }> = [];

    for (let i = 0; i < timestamps.length; i += 1) {
      const c = closes[i];
      if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
      const iso = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
      rawPts.push({
        date: iso,
        timestamp: Date.parse(`${iso}T00:00:00Z`),
        close: c,
      });
    }

    const startTs = rawPts[0]?.timestamp ?? Date.now();
    const points = rawPts.map((pt) => {
      const years = Math.max(0, (pt.timestamp - startTs) / (365.25 * 86400 * 1000));
      const triAdjusted = pt.close * Math.pow(1.0135, years);
      return {
        date: pt.date,
        timestamp: pt.timestamp,
        close: Number(triAdjusted.toFixed(2)),
      };
    });

    const out: BenchmarkSeries = {
      symbol: '^NSEI_TRI',
      name: 'NIFTY 50 TRI (Div. Adjusted)',
      points,
    };
    benchmarkCache.set('TRI_YAHOO_NSEI', { expiresAt: Date.now() + 3 * 60 * 60 * 1000, data: out });
    return out;
  } catch {
    return { symbol: '^NSEI_TRI', name: 'NIFTY 50 TRI (Unavailable)', points: [] };
  }
}

export async function fetchBenchmarkSeries(category: string): Promise<BenchmarkSeries> {
  const spec = getCategoryBenchmarkSpec(category);
  if (!spec) {
    return {
      symbol: 'BOND_68',
      name: 'CRISIL Short Term / 6.8% TRI Proxy',
      points: [],
    };
  }

  const cached = benchmarkCache.get(spec.cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.data, name: spec.name };
  }

  const indexSeries = await fetchMfSchemeSeries(spec.amfiSchemeCode);
  if (indexSeries && indexSeries.points.length >= 60) {
    const startTs = indexSeries.points[0].timestamp;
    const annualAddBack = spec.terAddBackPct / 100;
    const points = indexSeries.points.map((pt) => {
      const years = Math.max(0, (pt.timestamp - startTs) / (365.25 * 86400 * 1000));
      const grossTriVal = pt.nav * Math.pow(1 + annualAddBack, years);
      return {
        date: pt.date,
        timestamp: pt.timestamp,
        close: Number(grossTriVal.toFixed(4)),
      };
    });

    const out: BenchmarkSeries = {
      symbol: spec.cacheKey,
      name: spec.name,
      points,
    };
    benchmarkCache.set(spec.cacheKey, {
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      data: out,
    });
    return out;
  }

  return fetchYahooNiftyTriFallback();
}

export async function findDirectTwinScheme(
  series: ParsedSchemeSeries
): Promise<ParsedSchemeSeries | null> {
  if (series.planType === 'Direct') return null;

  const cleanedStem = series.schemeName
    .replace(/\bregular\b/gi, '')
    .replace(/\bplan\b/gi, '')
    .replace(/\bgrowth\b/gi, '')
    .replace(/\boption\b/gi, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s*-\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const queries = [
    `${cleanedStem} Direct Growth`,
    cleanedStem.split(' ').slice(0, 4).join(' '),
  ];

  for (const q of queries) {
    const matches = await searchMutualFunds(q);
    const directMatch = matches.find(
      (m) =>
        m.planType === 'Direct' &&
        m.optionType === 'Growth' &&
        m.schemeCode !== series.schemeCode &&
        m.schemeName.toLowerCase().includes(cleanedStem.split(' ')[0].toLowerCase())
    );
    if (directMatch) {
      const directSeries = await fetchMfSchemeSeries(directMatch.schemeCode);
      if (directSeries) return directSeries;
    }
  }
  return null;
}
