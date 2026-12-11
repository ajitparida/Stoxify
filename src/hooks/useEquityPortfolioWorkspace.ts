import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  batchCreateHoldings,
  batchDeleteHoldings,
  createHolding,
  deleteHolding,
  removeWatchlistItem,
  subscribeHoldings,
  subscribeWatchlist,
  updateHolding,
  upsertWatchlistItem,
} from '../firebase';
import type { Exchange, HoldingRecord, HoldingSource, WatchlistRecord } from '../types/market';
import { DEFAULT_WATCHLIST_SYMBOLS, SAMPLE_HOLDINGS } from '../utils/portfolioAnalytics';

type ShowToastFn = (message: string, type?: 'success' | 'error') => void;

export function useEquityPortfolioWorkspace(
  user: User | null,
  authReady: boolean,
  showToast: ShowToastFn
) {
  const [cloudHoldings, setCloudHoldings] = useState<HoldingRecord[]>([]);
  const [cloudWatchlist, setCloudWatchlist] = useState<WatchlistRecord[]>([]);
  const [guestHoldings, setGuestHoldings] = useState<HoldingRecord[]>([]);
  const [guestWatchlist, setGuestWatchlist] = useState<string[]>(DEFAULT_WATCHLIST_SYMBOLS);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudHoldings([]);
      setCloudWatchlist([]);
      return;
    }

    const unsubHoldings = subscribeHoldings(
      user.uid,
      (items) => setCloudHoldings(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync cloud holdings.', 'error');
      }
    );

    const unsubWatchlist = subscribeWatchlist(
      user.uid,
      (items) => setCloudWatchlist(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync cloud watchlist.', 'error');
      }
    );

    return () => {
      unsubHoldings();
      unsubWatchlist();
    };
  }, [authReady, user, showToast]);

  const activeHoldings = user ? cloudHoldings : guestHoldings;

  const activeWatchlistSymbols = useMemo(() => {
    if (user) {
      return cloudWatchlist.length > 0
        ? Array.from(new Set(cloudWatchlist.map((w) => w.symbol)))
        : DEFAULT_WATCHLIST_SYMBOLS.slice(0, 5);
    }
    return Array.from(new Set(guestWatchlist));
  }, [user, cloudWatchlist, guestWatchlist]);

  const handleSaveHolding = async (data: {
    id?: string;
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
    quantity: number;
    avgBuyPrice: number;
    buyDate: string;
    notes: string;
    source: HoldingSource;
  }) => {
    if (user) {
      if (data.id) {
        await updateHolding(user.uid, data.id, {
          quantity: data.quantity,
          avgBuyPrice: data.avgBuyPrice,
          buyDate: data.buyDate,
          sector: data.sector,
          notes: data.notes,
        });
        showToast(`Updated ${data.symbol} in cloud portfolio.`);
      } else {
        await createHolding(user.uid, data);
        showToast(`Added ${data.symbol} to cloud portfolio.`);
      }
    } else {
      if (data.id) {
        setGuestHoldings((prev) =>
          prev.map((h) => (h.id === data.id ? { ...h, ...data } : h))
        );
        showToast(`Updated ${data.symbol} in session portfolio.`);
      } else {
        setGuestHoldings((prev) => [
          ...prev,
          {
            ...data,
            id: `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            userId: 'guest',
          },
        ]);
        showToast(`Added ${data.symbol} (sign in to save permanently).`);
      }
    }
  };

  const handleDeleteHolding = async (holdingId: string) => {
    if (user) {
      try {
        await deleteHolding(user.uid, holdingId);
        showToast('Holding removed from cloud portfolio.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to delete holding.', 'error');
      }
    } else {
      setGuestHoldings((prev) => prev.filter((h) => h.id !== holdingId));
      showToast('Holding removed from session.');
    }
  };

  const handleImportScreenshotHoldings = async (
    rows: Array<{
      symbol: string;
      companyName: string;
      exchange: Exchange;
      sector: string;
      quantity: number;
      avgBuyPrice: number;
      buyDate: string;
      notes: string;
    }>,
    options?: { replaceExisting?: boolean }
  ) => {
    const shouldReplace = Boolean(options?.replaceExisting);
    if (user) {
      if (shouldReplace && cloudHoldings.length > 0) {
        await batchDeleteHoldings(
          user.uid,
          cloudHoldings.map((h) => h.id)
        );
      }
      await batchCreateHoldings(
        user.uid,
        rows.map((r) => ({ ...r, source: 'screenshot' as const }))
      );
      showToast(
        shouldReplace
          ? `Replaced portfolio with ${rows.length} verified holdings.`
          : `Imported ${rows.length} verified holdings to your cloud portfolio.`
      );
    } else {
      const mapped: HoldingRecord[] = rows.map((r, i) => ({
        ...r,
        id: `shot_${Date.now()}_${i}`,
        userId: 'guest',
        source: 'screenshot',
      }));
      setGuestHoldings((prev) => (shouldReplace ? mapped : [...mapped, ...prev]));
      showToast(
        shouldReplace
          ? `Replaced session holdings with ${rows.length} verified positions.`
          : `Loaded ${rows.length} holdings into active workspace. Sign in to sync permanently.`
      );
    }
  };

  const isInWatchlist = useCallback(
    (sym: string) => {
      if (user) return cloudWatchlist.some((w) => w.symbol === sym);
      return guestWatchlist.includes(sym);
    },
    [user, cloudWatchlist, guestWatchlist]
  );

  const handleToggleWatchlist = async (
    symbol: string,
    companyName: string,
    exchange: Exchange,
    sector: string
  ) => {
    if (user) {
      const existing = cloudWatchlist.find((w) => w.symbol === symbol);
      if (existing) {
        await removeWatchlistItem(user.uid, existing.id);
        showToast(`Removed ${symbol} from watchlist.`);
      } else {
        await upsertWatchlistItem(user.uid, { symbol, companyName, exchange, sector });
        showToast(`Added ${symbol} to cloud watchlist.`);
      }
    } else {
      setGuestWatchlist((prev) =>
        prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [symbol, ...prev]
      );
      showToast(
        guestWatchlist.includes(symbol)
          ? `Removed ${symbol} from watchlist.`
          : `Added ${symbol} to watchlist.`
      );
    }
  };

  const handleAddObSymbolToWatchlist = async (
    symbol: string,
    companyName: string,
    sector: string,
    alertPrice?: number
  ) => {
    const exchange: Exchange = symbol.endsWith('.BO') ? 'BSE' : 'NSE';
    if (user) {
      await upsertWatchlistItem(user.uid, {
        symbol,
        companyName,
        exchange,
        sector,
        targetAlertPrice: alertPrice,
      });
      showToast(
        `Added ${symbol} to cloud watchlist${alertPrice ? ` (OB zone ₹${alertPrice.toFixed(1)})` : ''}.`
      );
    } else {
      setGuestWatchlist((prev) => (prev.includes(symbol) ? prev : [symbol, ...prev]));
      showToast(`Added ${symbol} to watchlist.`);
    }
  };

  const seedDemoEquities = async () => {
    if (user) {
      await batchCreateHoldings(
        user.uid,
        SAMPLE_HOLDINGS.map((h) => ({
          symbol: h.symbol,
          companyName: h.companyName,
          exchange: h.exchange,
          sector: h.sector,
          quantity: h.quantity,
          avgBuyPrice: h.avgBuyPrice,
          buyDate: h.buyDate,
          notes: h.notes || '',
          source: h.source,
        }))
      );
    } else {
      setGuestHoldings(SAMPLE_HOLDINGS);
    }
  };

  const clearAllEquities = async () => {
    if (user) {
      await batchDeleteHoldings(
        user.uid,
        cloudHoldings.map((h) => h.id)
      );
    } else {
      setGuestHoldings([]);
    }
  };

  return {
    activeHoldings,
    activeWatchlistSymbols,
    isInWatchlist,
    handleSaveHolding,
    handleDeleteHolding,
    handleImportScreenshotHoldings,
    handleToggleWatchlist,
    handleAddObSymbolToWatchlist,
    seedDemoEquities,
    clearAllEquities,
  };
}
