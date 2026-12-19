import { INDIAN_STOCK_UNIVERSE } from '../indianMarketCatalog.ts';
import { YAHOO_HEADERS } from '../lib/yahoo.ts';
import type { SearchResultItem } from '../../src/types/market.ts';

interface SearchCacheEntry {
  data: SearchResultItem[];
  expiresAt: number;
}

const SEARCH_TTL_MS = 300_000;
const searchCache = new Map<string, SearchCacheEntry>();

export async function searchIndianStocks(queryText: string): Promise<SearchResultItem[]> {
  const q = queryText.trim();
  if (!q) {
    return INDIAN_STOCK_UNIVERSE.slice(0, 12).map((item) => ({
      symbol: item.symbol,
      ticker: item.ticker,
      name: item.name,
      exchange: item.exchange === 'BSE' ? 'BSE' : 'NSE',
      sector: item.sector,
      type: 'EQUITY',
    }));
  }

  const upper = q.toUpperCase();
  const cached = searchCache.get(upper);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Local catalog matches first
  const localMatches: SearchResultItem[] = INDIAN_STOCK_UNIVERSE.filter(
    (s) =>
      s.ticker.toUpperCase().includes(upper) ||
      s.name.toUpperCase().includes(upper) ||
      s.symbol.toUpperCase().includes(upper) ||
      s.aliases?.some((a) => a.toUpperCase().includes(upper))
  ).map((s) => ({
    symbol: s.symbol,
    ticker: s.ticker,
    name: s.name,
    exchange: s.exchange === 'BSE' ? 'BSE' : 'NSE',
    sector: s.sector,
    type: 'EQUITY',
  }));

  // Live Yahoo Finance v1 search for any NSE/BSE stock outside the curated 36
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      q
    )}&quotesCount=14&newsCount=0&region=IN&lang=en-IN`;
    const res = await fetch(url, {
      headers: YAHOO_HEADERS,
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        quotes?: Array<{
          symbol?: string;
          shortname?: string;
          longname?: string;
          quoteType?: string;
          sector?: string;
        }>;
      };
      const seen = new Set(localMatches.map((m) => m.symbol));
      for (const item of json.quotes ?? []) {
        const sym = (item.symbol ?? '').toUpperCase();
        if (!sym.endsWith('.NS') && !sym.endsWith('.BO')) continue;
        if (seen.has(sym)) continue;
        seen.add(sym);
        localMatches.push({
          symbol: sym,
          ticker: sym.replace(/\.(NS|BO)$/, ''),
          name: item.longname || item.shortname || sym,
          exchange: sym.endsWith('.BO') ? 'BSE' : 'NSE',
          sector: item.sector || 'Equities',
          type: item.quoteType || 'EQUITY',
        });
      }
    }
  } catch {
    // Graceful fallback to localMatches
  }

  const sliced = localMatches.slice(0, 15);
  searchCache.set(upper, {
    data: sliced,
    expiresAt: Date.now() + SEARCH_TTL_MS,
  });
  return sliced;
}
