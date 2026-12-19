import {
  INDIAN_STOCK_UNIVERSE,
  RESEARCH_SIGNAL_TEMPLATES,
} from '../indianMarketCatalog.ts';
import {
  containsWholeToken,
  isPricePlausible,
  resolveActiveMarketSymbol,
} from './symbolCatalogAndRemap.ts';
import { searchIndianStocks } from './marketSearch.ts';
import { getQuote, getQuotes } from './yahooQuoteAndChartClient.ts';
import type {
  Exchange,
  MarketQuote,
  ResearchSignal,
  SearchResultItem,
} from '../../src/types/market.ts';

export async function getScreenerUniverse(): Promise<MarketQuote[]> {
  const symbols = INDIAN_STOCK_UNIVERSE.map((s) => s.symbol);
  const quotes = await getQuotes(symbols);
  return symbols.map((sym) => quotes[sym]).filter((q): q is MarketQuote => Boolean(q));
}

export async function getLiveResearchSignals(): Promise<
  Array<ResearchSignal & { liveQuote: MarketQuote | null }>
> {
  const symbols = RESEARCH_SIGNAL_TEMPLATES.map((t) => t.symbol);
  const quotes = await getQuotes(symbols);

  return RESEARCH_SIGNAL_TEMPLATES.map((tpl) => {
    const quote = quotes[tpl.symbol] ?? null;
    const anchor = quote?.price ?? 1000;
    const roundToTick = (n: number) => Number(n.toFixed(1));

    return {
      id: tpl.id,
      symbol: tpl.symbol,
      ticker: tpl.ticker,
      companyName: tpl.companyName,
      exchange: tpl.exchange,
      sector: tpl.sector,
      segment: tpl.segment,
      action: tpl.action,
      entryLow: roundToTick(anchor * (1 + tpl.entryPctLow)),
      entryHigh: roundToTick(anchor * (1 + tpl.entryPctHigh)),
      targetPrice: roundToTick(anchor * (1 + tpl.targetPct)),
      stopLoss: roundToTick(anchor * (1 + tpl.stopLossPct)),
      horizon: tpl.horizon,
      rationale: tpl.rationale,
      publishedDate: tpl.publishedDate,
      liveQuote: quote,
    };
  });
}

export async function resolveSymbolForScreenshot(
  rawName: string,
  guessedSymbol?: string,
  preferredExchange: Exchange = 'NSE',
  expectedPrice?: number
): Promise<{
  symbol: string;
  name: string;
  exchange: Exchange;
  sector: string;
  quote: MarketQuote | null;
}> {
  const cleanGuess = (guessedSymbol ?? '').trim().toUpperCase().replace(/[^A-Z0-9.&-]/g, '');
  const bareGuess = cleanGuess.replace(/\.(NS|BO)$/, '');
  const cleanRaw = rawName.trim().toUpperCase();
  const bareRaw = cleanRaw.replace(/-(EQ|BE|BZ|SM|ST|GC|GS|T2T)$/i, '').replace(/\.(NS|BO)$/, '');

  // 1. Exact catalog match ONLY (never loose substring matching like "GSPLTRANS".includes("LT"))
  const exactCatalogMatch = INDIAN_STOCK_UNIVERSE.find((s) => {
    const baseTicker = s.ticker.toUpperCase();
    if (bareGuess && (s.symbol === cleanGuess || baseTicker === bareGuess)) {
      return true;
    }
    if (bareRaw && baseTicker === bareRaw) {
      return true;
    }
    return s.aliases?.some((a) => {
      const upperAlias = a.toUpperCase();
      return (bareGuess && upperAlias === bareGuess) || upperAlias === bareRaw;
    });
  });

  if (exactCatalogMatch) {
    const suffix = preferredExchange === 'BSE' ? '.BO' : '.NS';
    const targetSym =
      preferredExchange === 'BSE' ? `${exactCatalogMatch.ticker}.BO` : exactCatalogMatch.symbol;
    const q =
      (await getQuote(targetSym)) ??
      (await getQuote(`${exactCatalogMatch.ticker}${suffix === '.BO' ? '.NS' : '.BO'}`));
    if (q && isPricePlausible(q.price, expectedPrice, false)) {
      return {
        symbol: q.symbol,
        name: exactCatalogMatch.name,
        exchange: q.symbol.endsWith('.BO') ? 'BSE' : 'NSE',
        sector: exactCatalogMatch.sector,
        quote: q,
      };
    }
  }

  // 2. Direct exchange ticker lookup (.NS / .BO) BEFORE any fuzzy matching
  const directCandidates: string[] = [];
  const addDirectTicker = (ticker: string) => {
    if (!ticker || /\s/.test(ticker)) return;
    const active = resolveActiveMarketSymbol(ticker).replace(/\.(NS|BO)$/, '');
    const pair =
      preferredExchange === 'BSE'
        ? [`${active}.BO`, `${active}.NS`]
        : [`${active}.NS`, `${active}.BO`];
    for (const sym of pair) {
      if (!directCandidates.includes(sym)) directCandidates.push(sym);
    }
  };

  if (bareGuess) addDirectTicker(bareGuess);
  if (bareRaw && /^[A-Z0-9&-]{2,24}$/.test(bareRaw)) addDirectTicker(bareRaw);

  let bestDirectMismatch: {
    symbol: string;
    name: string;
    exchange: Exchange;
    sector: string;
    quote: MarketQuote;
  } | null = null;

  for (const sym of directCandidates) {
    const q = await getQuote(sym);
    if (!q) continue;
    const candidateResult = {
      symbol: q.symbol,
      name: q.shortName,
      exchange: (q.symbol.endsWith('.BO') ? 'BSE' : 'NSE') as Exchange,
      sector: q.sector,
      quote: q,
    };
    if (isPricePlausible(q.price, expectedPrice, false)) {
      return candidateResult;
    }
    if (!bestDirectMismatch) bestDirectMismatch = candidateResult;
  }

  // 3. Word-boundary fuzzy catalog match (for company names from broker screenshots, e.g. "Larsen & Toubro")
  const fuzzyCatalogMatch = INDIAN_STOCK_UNIVERSE.find((s) => {
    const baseTicker = s.ticker.toUpperCase();
    const upperName = s.name.toUpperCase();
    if (baseTicker.length >= 4 && containsWholeToken(cleanRaw, baseTicker)) {
      return true;
    }
    if (cleanRaw.length >= 5 && upperName.includes(cleanRaw)) {
      return true;
    }
    return s.aliases?.some((a) => {
      const upperAlias = a.toUpperCase();
      return upperAlias.length >= 4 && containsWholeToken(cleanRaw, upperAlias);
    });
  });

  if (fuzzyCatalogMatch) {
    const suffix = preferredExchange === 'BSE' ? '.BO' : '.NS';
    const targetSym =
      preferredExchange === 'BSE' ? `${fuzzyCatalogMatch.ticker}.BO` : fuzzyCatalogMatch.symbol;
    const q =
      (await getQuote(targetSym)) ??
      (await getQuote(`${fuzzyCatalogMatch.ticker}${suffix === '.BO' ? '.NS' : '.BO'}`));
    if (q && isPricePlausible(q.price, expectedPrice, true)) {
      return {
        symbol: q.symbol,
        name: fuzzyCatalogMatch.name,
        exchange: q.symbol.endsWith('.BO') ? 'BSE' : 'NSE',
        sector: fuzzyCatalogMatch.sector,
        quote: q,
      };
    }
  }

  // 4. Fallback to Yahoo search using raw company name / ticker, ranked by expectedPrice proximity
  const searchQueries = Array.from(new Set([rawName.trim(), bareGuess].filter(Boolean)));
  const searchPool: SearchResultItem[] = [];
  const seenSearchSyms = new Set<string>();
  for (const queryTerm of searchQueries) {
    const results = await searchIndianStocks(queryTerm);
    for (const sr of results.slice(0, 4)) {
      if (!seenSearchSyms.has(sr.symbol)) {
        seenSearchSyms.add(sr.symbol);
        searchPool.push(sr);
      }
    }
  }

  let bestSearchCandidate: {
    symbol: string;
    name: string;
    exchange: Exchange;
    sector: string;
    quote: MarketQuote;
    priceDist: number;
  } | null = null;

  for (const sr of searchPool.slice(0, 5)) {
    const q = await getQuote(sr.symbol);
    if (!q) continue;
    if (!isPricePlausible(q.price, expectedPrice, true)) continue;
    const priceDist =
      expectedPrice && expectedPrice > 0
        ? Math.abs(q.price - expectedPrice) / expectedPrice
        : 0;
    if (!bestSearchCandidate || priceDist < bestSearchCandidate.priceDist) {
      bestSearchCandidate = {
        symbol: q.symbol,
        name: sr.name,
        exchange: sr.exchange,
        sector: sr.sector,
        quote: q,
        priceDist,
      };
    }
  }

  if (bestSearchCandidate) {
    return {
      symbol: bestSearchCandidate.symbol,
      name: bestSearchCandidate.name,
      exchange: bestSearchCandidate.exchange,
      sector: bestSearchCandidate.sector,
      quote: bestSearchCandidate.quote,
    };
  }

  if (bestDirectMismatch) {
    return bestDirectMismatch;
  }

  const fallbackTicker = (bareGuess || bareRaw.split(/\s+/)[0] || 'UNKNOWN')
    .replace(/\.(NS|BO)$/, '')
    .replace(/[^A-Z0-9&-]/g, '');

  return {
    symbol: `${fallbackTicker}.${preferredExchange === 'BSE' ? 'BO' : 'NS'}`,
    name: rawName,
    exchange: preferredExchange,
    sector: 'Equities',
    quote: null,
  };
}
