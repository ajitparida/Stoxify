import {
  INDIAN_INDICES,
  INDIAN_STOCK_UNIVERSE,
  type CatalogStock,
} from '../indianMarketCatalog.ts';

const CATALOG_BY_SYMBOL = new Map<string, CatalogStock>();
for (const item of [...INDIAN_INDICES, ...INDIAN_STOCK_UNIVERSE]) {
  CATALOG_BY_SYMBOL.set(item.symbol.toUpperCase(), item);
}

// Corporate-action / demerger / ticker rename remaps so legacy saved watchlists & imported holdings resolve live
const RETIRED_SYMBOL_REMAP: Record<string, string> = {
  'TATAMOTORS.NS': 'TMPV.NS',
  'TATAMOTORS.BO': 'TMPV.BO',
  TATAMOTORS: 'TMPV.NS',
  'ZOMATO.NS': 'ETERNAL.NS',
  'ZOMATO.BO': 'ETERNAL.BO',
  ZOMATO: 'ETERNAL.NS',
  'MINDTREE.NS': 'LTIM.NS',
  'MINDTREE.BO': 'LTIM.BO',
  MINDTREE: 'LTIM.NS',
  'LTI.NS': 'LTIM.NS',
  'LTI.BO': 'LTIM.BO',
  LTI: 'LTIM.NS',
  'MCDOWELL-N.NS': 'UNITDSPR.NS',
  'MCDOWELL-N.BO': 'UNITDSPR.BO',
  'MCDOWELL-N': 'UNITDSPR.NS',
  'CADILAHC.NS': 'ZYDUSLIFE.NS',
  'CADILAHC.BO': 'ZYDUSLIFE.BO',
  CADILAHC: 'ZYDUSLIFE.NS',
  'INFRATEL.NS': 'INDUSTOWER.NS',
  'INFRATEL.BO': 'INDUSTOWER.BO',
  INFRATEL: 'INDUSTOWER.NS',
  'ADANITRANS.NS': 'ADANIENSOL.NS',
  'ADANITRANS.BO': 'ADANIENSOL.BO',
  ADANITRANS: 'ADANIENSOL.NS',
  'SRTRANSFIN.NS': 'SHRIRAMFIN.NS',
  'SRTRANSFIN.BO': 'SHRIRAMFIN.BO',
  SRTRANSFIN: 'SHRIRAMFIN.NS',
  'PVR.NS': 'PVRINOX.NS',
  'PVR.BO': 'PVRINOX.BO',
  PVR: 'PVRINOX.NS',
  'GMRINFRA.NS': 'GMRAIRPORT.NS',
  'GMRINFRA.BO': 'GMRAIRPORT.BO',
  GMRINFRA: 'GMRAIRPORT.NS',
  'GSPL.NS': 'GSPLTRANS.NS',
  'GSPL.BO': 'GSPLTRANS.BO',
  GSPL: 'GSPLTRANS.NS',
  // Legacy safety aliases for previously sanitized NSE tickers containing '&'
  'AREM.NS': 'ARE&M.NS',
  'AREM.BO': 'ARE&M.BO',
  AREM: 'ARE&M.NS',
  'MM.NS': 'M&M.NS',
  'MM.BO': 'M&M.BO',
  MM: 'M&M.NS',
  'MMFIN.NS': 'M&MFIN.NS',
  'MMFIN.BO': 'M&MFIN.BO',
  MMFIN: 'M&MFIN.NS',
  'JKBANK.NS': 'J&KBANK.NS',
  'JKBANK.BO': 'J&KBANK.BO',
  JKBANK: 'J&KBANK.NS',
};

export function resolveActiveMarketSymbol(symbol: string): string {
  const upper = symbol.trim().toUpperCase();
  return RETIRED_SYMBOL_REMAP[upper] ?? upper;
}

export function findCatalogEntry(symbol: string): CatalogStock | undefined {
  const upper = resolveActiveMarketSymbol(symbol);
  if (CATALOG_BY_SYMBOL.has(upper)) return CATALOG_BY_SYMBOL.get(upper);
  const tickerOnly = upper.replace(/\.(NS|BO)$/, '');
  return INDIAN_STOCK_UNIVERSE.find(
    (s) =>
      s.ticker.toUpperCase() === tickerOnly ||
      s.aliases?.some((a) => a.toUpperCase() === tickerOnly)
  );
}

export function pctReturn(closes: number[], lookbackBars: number): number | null {
  if (closes.length <= lookbackBars) return null;
  const latest = closes[closes.length - 1];
  const prev = closes[closes.length - 1 - lookbackBars];
  if (!prev || prev <= 0) return null;
  return Number((((latest - prev) / prev) * 100).toFixed(2));
}

export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function containsWholeToken(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const rx = new RegExp(`(^|[^A-Z0-9&])${escapeRegExp(needle)}([^A-Z0-9&]|$)`);
  return rx.test(haystack);
}

export function isPricePlausible(
  livePrice: number | null | undefined,
  expectedPrice: number | null | undefined,
  strict = false
): boolean {
  if (!livePrice || livePrice <= 0) return false;
  if (!expectedPrice || expectedPrice <= 0) return true;
  const ratio = livePrice / expectedPrice;
  return strict ? ratio >= 0.35 && ratio <= 2.8 : ratio >= 0.2 && ratio <= 5.0;
}
