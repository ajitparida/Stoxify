import { runWithConcurrency } from './lib/concurrency.ts';
import type {
  CorporateAlertCategory,
  CorporateAlertItem,
  CorporateAlertsFeedResponse,
} from '../src/types/market.ts';
import {
  DEFAULT_FLAGSHIP_SYMBOLS,
  normalizeSymbolKey,
  sanitizeFilingUrl,
} from './corporateAlerts/alertNormalizationAndCopy.ts';
import {
  clearExchangeAlertCaches,
  fetchBseCorporateAnnouncements,
  fetchYahooSymbolCorporateEvents,
} from './corporateAlerts/alertExchangeFetchers.ts';
import {
  analyzeUploadedFilingPdf,
  summarizeCorporateAlertWithAi,
} from './corporateAlerts/alertAiBriefEngine.ts';

export { analyzeUploadedFilingPdf, sanitizeFilingUrl, summarizeCorporateAlertWithAi };

export async function getCorporateAlertsFeed(params: {
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  customSymbols: string[];
  mutedSymbols: string[];
  categories?: CorporateAlertCategory[];
  forceRefresh?: boolean;
}): Promise<CorporateAlertsFeedResponse> {
  if (params.forceRefresh) {
    clearExchangeAlertCaches();
  }

  const mutedSet = new Set(params.mutedSymbols.map(normalizeSymbolKey).filter(Boolean));
  const portfolioSet = new Set(
    params.portfolioSymbols.map(normalizeSymbolKey).filter((s) => s && !mutedSet.has(s))
  );
  const watchlistSet = new Set(
    params.watchlistSymbols.map(normalizeSymbolKey).filter((s) => s && !mutedSet.has(s))
  );
  const customSet = new Set(
    params.customSymbols.map(normalizeSymbolKey).filter((s) => s && !mutedSet.has(s))
  );

  const trackedSymbols = Array.from(new Set([...portfolioSet, ...watchlistSet, ...customSet]));
  const querySymbols = (trackedSymbols.length > 0 ? trackedSymbols : DEFAULT_FLAGSHIP_SYMBOLS).slice(
    0,
    18
  );

  const [bseAlerts, symbolEventBatches] = await Promise.all([
    fetchBseCorporateAnnouncements(),
    runWithConcurrency(querySymbols, 4, fetchYahooSymbolCorporateEvents),
  ]);

  const sourcesUsed: string[] = [];
  if (bseAlerts.length > 0) sourcesUsed.push('BSE Corporate Filings');
  if (symbolEventBatches.some((b) => b.length > 0)) {
    sourcesUsed.push('Exchange Dividends, Splits & Earnings');
  }

  const allRaw = [...bseAlerts, ...symbolEventBatches.flat()];
  const deduped = new Map<string, CorporateAlertItem>();

  const enabledCats =
    params.categories && params.categories.length > 0 ? new Set(params.categories) : null;

  for (const item of allRaw) {
    if (mutedSet.has(item.symbol)) continue;
    if (enabledCats && !enabledCats.has(item.category)) continue;

    const trackedReason: CorporateAlertItem['trackedReason'] = portfolioSet.has(item.symbol)
      ? 'HOLDING'
      : watchlistSet.has(item.symbol)
      ? 'WATCHLIST'
      : customSet.has(item.symbol)
      ? 'CUSTOM'
      : 'MARKET';

    const enriched: CorporateAlertItem = {
      ...item,
      trackedReason,
    };

    const existing = deduped.get(enriched.id);
    if (!existing || (enriched.aiSummarized && !existing.aiSummarized)) {
      deduped.set(enriched.id, enriched);
    }
  }

  const sorted = Array.from(deduped.values())
    .sort((a, b) => {
      const aTracked = a.trackedReason !== 'MARKET' ? 1 : 0;
      const bTracked = b.trackedReason !== 'MARKET' ? 1 : 0;
      if (aTracked !== bTracked) return bTracked - aTracked;
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    })
    .slice(0, 80);

  const counts = {
    total: sorted.length,
    earnings: sorted.filter((a) => a.category === 'EARNINGS').length,
    actions: sorted.filter((a) => a.category !== 'EARNINGS').length,
    trackedMatches: sorted.filter((a) => a.trackedReason !== 'MARKET').length,
  };

  return {
    alerts: sorted,
    trackedSymbols,
    counts,
    sourcesUsed: sourcesUsed.length > 0 ? sourcesUsed : ['Exchange Feed'],
    fetchedAt: new Date().toISOString(),
  };
}
