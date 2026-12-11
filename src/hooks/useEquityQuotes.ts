import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MarketQuote } from '../types/market';
import { apiFetch } from '../utils/apiClient';

export function isIndianMarketLikelyOpen(nowDate = new Date()): boolean {
  const istMs = nowDate.getTime() + 5.5 * 60 * 60 * 1000;
  const ist = new Date(istMs);
  const day = ist.getUTCDay(); // 0=Sun, 6=Sat
  if (day === 0 || day === 6) return false;
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  // NSE/BSE session: 09:00 to 15:40 IST (includes pre-open & post-close settlement)
  return mins >= 540 && mins <= 940;
}

interface UseEquityQuotesParams {
  holdingSymbols: string[];
  watchlistSymbols: string[];
  algoSymbols: string[];
}

export function useEquityQuotes({
  holdingSymbols,
  watchlistSymbols,
  algoSymbols,
}: UseEquityQuotesParams) {
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});
  const [loadingQuotes, setLoadingQuotes] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [autoPoll, setAutoPoll] = useState(true);

  const polledSymbolsKey = useMemo(() => {
    const set = new Set<string>([
      '^NSEI',
      '^BSESN',
      '^NSEBANK',
      ...holdingSymbols,
      ...watchlistSymbols,
      ...algoSymbols,
    ]);
    return Array.from(set).sort().join(',');
  }, [holdingSymbols, watchlistSymbols, algoSymbols]);

  const lastQuoteFetchRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });

  const fetchQuotes = useCallback(
    async (forceRefresh = false) => {
      if (!polledSymbolsKey) return;
      const now = Date.now();
      // Deduplicate rapid back-to-back calls for the exact same symbol set during mount/hydration
      if (
        !forceRefresh &&
        lastQuoteFetchRef.current.key === polledSymbolsKey &&
        now - lastQuoteFetchRef.current.at < 8_000
      ) {
        return;
      }
      lastQuoteFetchRef.current = { key: polledSymbolsKey, at: now };

      const symbolsList = polledSymbolsKey.split(',').filter(Boolean);
      if (symbolsList.length === 0) return;
      if (forceRefresh) setLoadingQuotes(true);
      try {
        const symbolChunks: string[][] = [];
        for (let i = 0; i < symbolsList.length; i += 50) {
          symbolChunks.push(symbolsList.slice(i, i + 50));
        }

        const settled = await Promise.allSettled(
          symbolChunks.map(async (chunk) => {
            const refreshParam = forceRefresh ? '&refresh=1' : '';
            const res = await apiFetch(
              `/api/market/quotes?symbols=${encodeURIComponent(chunk.join(','))}${refreshParam}`
            );
            if (!res.ok) throw new Error('Quote refresh failed');
            return (await res.json()) as {
              quotes: Record<string, MarketQuote>;
              fetchedAt: string;
            };
          })
        );

        const mergedQuotes: Record<string, MarketQuote> = {};
        let latestFetchedAt: string | null = null;
        for (const outcome of settled) {
          if (outcome.status === 'fulfilled') {
            Object.assign(mergedQuotes, outcome.value.quotes || {});
            if (outcome.value.fetchedAt) latestFetchedAt = outcome.value.fetchedAt;
          }
        }

        if (Object.keys(mergedQuotes).length > 0) {
          setQuotes((prev) => ({ ...prev, ...mergedQuotes }));
          setLastUpdated(latestFetchedAt ?? new Date().toISOString());
        }
      } catch {
        // Keep stale quotes silently on transient polling blip
      } finally {
        setLoadingQuotes(false);
      }
    },
    [polledSymbolsKey]
  );

  useEffect(() => {
    void fetchQuotes();
    if (!autoPoll) return;

    const pollMs = isIndianMarketLikelyOpen() ? 20_000 : 180_000;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void fetchQuotes();
    }, pollMs);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        if (Date.now() - lastQuoteFetchRef.current.at >= 20_000) {
          void fetchQuotes();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchQuotes, autoPoll]);

  return {
    quotes,
    loadingQuotes,
    lastUpdated,
    autoPoll,
    setAutoPoll,
    fetchQuotes,
    niftyQuote: quotes['^NSEI'] ?? null,
    sensexQuote: quotes['^BSESN'] ?? null,
  };
}
