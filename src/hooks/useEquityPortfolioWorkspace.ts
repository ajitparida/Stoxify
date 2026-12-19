import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  batchCreateHoldings,
  batchDeleteHoldings,
  batchReorderWatchlistItems,
  batchUpsertWatchlistItems,
  createHolding,
  deleteHolding,
  removeWatchlistItem,
  subscribeHoldings,
  subscribeWatchlist,
  updateHolding,
  updateWatchlistItem,
  upsertWatchlistItem,
} from '../firebase';
import type {
  Exchange,
  HoldingRecord,
  HoldingSource,
  WatchlistAlertDirection,
  WatchlistRecord,
} from '../types/market';
import { DEFAULT_WATCHLIST_SYMBOLS, SAMPLE_HOLDINGS } from '../utils/portfolioAnalytics';

type ShowToastFn = (message: string, type?: 'success' | 'error') => void;

const GUEST_WATCHLIST_STORAGE_KEY = 'stoxify_guest_watchlist_v2';

function buildStarterWatchlistRecords(): WatchlistRecord[] {
  return DEFAULT_WATCHLIST_SYMBOLS.map((sym, idx) => ({
    id: sym.replace(/\./g, '_'),
    userId: 'guest',
    symbol: sym,
    companyName: sym.replace(/\.(NS|BO)$/, ''),
    exchange: sym.endsWith('.BO') ? 'BSE' : 'NSE',
    sector: 'Equities',
    targetAlertPrice: 0,
    alertDirection: 'ABOVE',
    alertTriggeredAt: '',
    alertAcknowledged: false,
    sortOrder: idx,
  }));
}

function loadGuestWatchlist(): WatchlistRecord[] {
  if (typeof window === 'undefined') return buildStarterWatchlistRecords();
  try {
    const raw = window.localStorage.getItem(GUEST_WATCHLIST_STORAGE_KEY);
    if (!raw) return buildStarterWatchlistRecords();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return buildStarterWatchlistRecords();
    }
    return parsed
      .filter((item) => item && typeof item.symbol === 'string')
      .map((item, idx) => ({
        id: String(item.id || item.symbol.replace(/\./g, '_')),
        userId: 'guest',
        symbol: String(item.symbol).toUpperCase(),
        companyName: String(item.companyName || item.symbol.replace(/\.(NS|BO)$/, '')),
        exchange: (item.exchange === 'BSE' ? 'BSE' : 'NSE') as Exchange,
        sector: String(item.sector || 'Equities'),
        targetAlertPrice:
          typeof item.targetAlertPrice === 'number' && item.targetAlertPrice >= 0
            ? item.targetAlertPrice
            : 0,
        alertDirection: (item.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE') as WatchlistAlertDirection,
        alertTriggeredAt: typeof item.alertTriggeredAt === 'string' ? item.alertTriggeredAt : '',
        alertAcknowledged: Boolean(item.alertAcknowledged),
        sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx,
      }));
  } catch {
    return buildStarterWatchlistRecords();
  }
}

export function useEquityPortfolioWorkspace(
  user: User | null,
  authReady: boolean,
  showToast: ShowToastFn
) {
  const [cloudHoldings, setCloudHoldings] = useState<HoldingRecord[]>([]);
  const [cloudWatchlist, setCloudWatchlist] = useState<WatchlistRecord[]>([]);
  const [guestHoldings, setGuestHoldings] = useState<HoldingRecord[]>([]);
  const [guestWatchlist, setGuestWatchlist] = useState<WatchlistRecord[]>(loadGuestWatchlist);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(GUEST_WATCHLIST_STORAGE_KEY, JSON.stringify(guestWatchlist));
    } catch {
      // ignore storage quota errors
    }
  }, [guestWatchlist]);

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

  const activeWatchlistItems = useMemo(() => {
    const source = user
      ? cloudWatchlist.length > 0
        ? cloudWatchlist
        : buildStarterWatchlistRecords().slice(0, 5)
      : guestWatchlist;

    return [...source].sort((a, b) => {
      const sa = typeof a.sortOrder === 'number' ? a.sortOrder : 9999;
      const sb = typeof b.sortOrder === 'number' ? b.sortOrder : 9999;
      if (sa !== sb) return sa - sb;
      return a.symbol.localeCompare(b.symbol);
    });
  }, [user, cloudWatchlist, guestWatchlist]);

  const activeWatchlistSymbols = useMemo(
    () => Array.from(new Set(activeWatchlistItems.map((w) => w.symbol))),
    [activeWatchlistItems]
  );

  // Materializes starter defaults into Firestore the first time a signed-in user customizes an empty cloud watchlist
  const ensureCloudWatchlistSeeded = useCallback(
    async (excludeSymbol?: string): Promise<WatchlistRecord[]> => {
      if (!user) return [];
      if (cloudWatchlist.length > 0) return activeWatchlistItems;
      const starters = buildStarterWatchlistRecords()
        .slice(0, 5)
        .filter((item) => !excludeSymbol || item.symbol !== excludeSymbol.toUpperCase());
      if (starters.length > 0) {
        await batchUpsertWatchlistItems(
          user.uid,
          starters.map((s, idx) => ({
            symbol: s.symbol,
            companyName: s.companyName,
            exchange: s.exchange,
            sector: s.sector,
            sortOrder: idx,
          }))
        );
      }
      return starters;
    },
    [user, cloudWatchlist.length, activeWatchlistItems]
  );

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
      const upper = sym.toUpperCase();
      return activeWatchlistItems.some((w) => w.symbol.toUpperCase() === upper);
    },
    [activeWatchlistItems]
  );

  const handleAddWatchlistStock = useCallback(
    async (input: {
      symbol: string;
      companyName: string;
      exchange: Exchange;
      sector: string;
      targetAlertPrice?: number;
      alertDirection?: WatchlistAlertDirection;
    }) => {
      const sym = input.symbol.trim().toUpperCase();
      const targetPrice =
        typeof input.targetAlertPrice === 'number' && input.targetAlertPrice > 0
          ? Number(input.targetAlertPrice.toFixed(2))
          : 0;
      const dir: WatchlistAlertDirection = input.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE';

      if (user) {
        const seeded = await ensureCloudWatchlistSeeded();
        const existing = cloudWatchlist.find((w) => w.symbol.toUpperCase() === sym);
        if (existing) {
          if (targetPrice > 0) {
            await updateWatchlistItem(user.uid, existing.id, {
              targetAlertPrice: targetPrice,
              alertDirection: dir,
              alertTriggeredAt: '',
              alertAcknowledged: false,
            });
            showToast(`Updated alert on ${sym} (${dir === 'ABOVE' ? '≥' : '≤'} ₹${targetPrice}).`);
          }
          return;
        }
        const nextSort =
          seeded.reduce((max, item) => Math.max(max, item.sortOrder ?? 0), -1) + 1;
        await upsertWatchlistItem(user.uid, {
          symbol: sym,
          companyName: input.companyName,
          exchange: input.exchange,
          sector: input.sector,
          targetAlertPrice: targetPrice,
          alertDirection: dir,
          alertTriggeredAt: '',
          alertAcknowledged: false,
          sortOrder: nextSort,
        });
        showToast(
          targetPrice > 0
            ? `Added ${sym} to cloud watchlist with ₹${targetPrice} alert.`
            : `Added ${sym} to cloud watchlist.`
        );
      } else {
        setGuestWatchlist((prev) => {
          const existing = prev.find((w) => w.symbol.toUpperCase() === sym);
          if (existing) {
            if (targetPrice <= 0) return prev;
            return prev.map((w) =>
              w.symbol.toUpperCase() === sym
                ? {
                    ...w,
                    targetAlertPrice: targetPrice,
                    alertDirection: dir,
                    alertTriggeredAt: '',
                    alertAcknowledged: false,
                  }
                : w
            );
          }
          const nextOrder = prev.reduce((max, item) => Math.max(max, item.sortOrder ?? 0), -1) + 1;
          return [
            ...prev,
            {
              id: sym.replace(/\./g, '_'),
              userId: 'guest',
              symbol: sym,
              companyName: input.companyName,
              exchange: input.exchange,
              sector: input.sector,
              targetAlertPrice: targetPrice,
              alertDirection: dir,
              alertTriggeredAt: '',
              alertAcknowledged: false,
              sortOrder: nextOrder,
            },
          ];
        });
        showToast(
          targetPrice > 0
            ? `Added ${sym} to watchlist with ₹${targetPrice} alert.`
            : `Added ${sym} to watchlist.`
        );
      }
    },
    [user, cloudWatchlist, ensureCloudWatchlistSeeded, showToast]
  );

  const handleToggleWatchlist = useCallback(
    async (symbol: string, companyName: string, exchange: Exchange, sector: string) => {
      const sym = symbol.trim().toUpperCase();
      if (user) {
        const existing = cloudWatchlist.find((w) => w.symbol.toUpperCase() === sym);
        if (existing) {
          await removeWatchlistItem(user.uid, existing.id);
          showToast(`Removed ${sym} from watchlist.`);
        } else {
          await ensureCloudWatchlistSeeded();
          const nextSort =
            activeWatchlistItems.reduce((max, item) => Math.max(max, item.sortOrder ?? 0), -1) + 1;
          await upsertWatchlistItem(user.uid, {
            symbol: sym,
            companyName,
            exchange,
            sector,
            sortOrder: nextSort,
          });
          showToast(`Added ${sym} to cloud watchlist.`);
        }
      } else {
        const exists = guestWatchlist.some((w) => w.symbol.toUpperCase() === sym);
        setGuestWatchlist((prev) => {
          if (exists) return prev.filter((w) => w.symbol.toUpperCase() !== sym);
          return [
            {
              id: sym.replace(/\./g, '_'),
              userId: 'guest',
              symbol: sym,
              companyName,
              exchange,
              sector,
              targetAlertPrice: 0,
              alertDirection: 'ABOVE',
              sortOrder: 0,
            },
            ...prev.map((w, idx) => ({ ...w, sortOrder: idx + 1 })),
          ];
        });
        showToast(exists ? `Removed ${sym} from watchlist.` : `Added ${sym} to watchlist.`);
      }
    },
    [user, cloudWatchlist, guestWatchlist, activeWatchlistItems, ensureCloudWatchlistSeeded, showToast]
  );

  const handleRemoveWatchlistStock = useCallback(
    async (symbol: string) => {
      const sym = symbol.trim().toUpperCase();
      if (user) {
        if (cloudWatchlist.length === 0) {
          await ensureCloudWatchlistSeeded(sym);
        } else {
          const existing = cloudWatchlist.find((w) => w.symbol.toUpperCase() === sym);
          if (existing) {
            await removeWatchlistItem(user.uid, existing.id);
          }
        }
        showToast(`Removed ${sym} from watchlist.`);
      } else {
        setGuestWatchlist((prev) => prev.filter((w) => w.symbol.toUpperCase() !== sym));
        showToast(`Removed ${sym} from watchlist.`);
      }
    },
    [user, cloudWatchlist, ensureCloudWatchlistSeeded, showToast]
  );

  const handleReorderWatchlist = useCallback(
    async (orderedSymbols: string[]) => {
      const normalized = orderedSymbols.map((s) => s.trim().toUpperCase());
      const rankMap = new Map(normalized.map((s, idx) => [s, idx]));

      if (user) {
        const list =
          cloudWatchlist.length > 0 ? cloudWatchlist : await ensureCloudWatchlistSeeded();
        const orderedIds = [...list]
          .sort((a, b) => {
            const ra = rankMap.get(a.symbol.toUpperCase()) ?? 9999;
            const rb = rankMap.get(b.symbol.toUpperCase()) ?? 9999;
            return ra - rb;
          })
          .map((item) => item.id);
        await batchReorderWatchlistItems(user.uid, orderedIds);
      } else {
        setGuestWatchlist((prev) =>
          [...prev]
            .sort((a, b) => {
              const ra = rankMap.get(a.symbol.toUpperCase()) ?? 9999;
              const rb = rankMap.get(b.symbol.toUpperCase()) ?? 9999;
              return ra - rb;
            })
            .map((item, idx) => ({ ...item, sortOrder: idx }))
        );
      }
    },
    [user, cloudWatchlist, ensureCloudWatchlistSeeded]
  );

  const handleMoveWatchlistItem = useCallback(
    async (symbol: string, direction: 'up' | 'down') => {
      const syms = activeWatchlistItems.map((w) => w.symbol);
      const idx = syms.findIndex((s) => s.toUpperCase() === symbol.toUpperCase());
      if (idx === -1) return;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= syms.length) return;
      const next = [...syms];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      await handleReorderWatchlist(next);
    },
    [activeWatchlistItems, handleReorderWatchlist]
  );

  const handleSetWatchlistAlert = useCallback(
    async (
      symbol: string,
      targetAlertPrice: number,
      alertDirection: WatchlistAlertDirection,
      meta?: { companyName?: string; exchange?: Exchange; sector?: string }
    ) => {
      const sym = symbol.trim().toUpperCase();
      const cleanPrice = targetAlertPrice > 0 ? Number(targetAlertPrice.toFixed(2)) : 0;

      if (user) {
        if (cloudWatchlist.length === 0) {
          await ensureCloudWatchlistSeeded();
        }
        const existing = cloudWatchlist.find((w) => w.symbol.toUpperCase() === sym);
        const itemId = existing?.id || sym.replace(/\./g, '_');
        if (existing) {
          await updateWatchlistItem(user.uid, itemId, {
            targetAlertPrice: cleanPrice,
            alertDirection,
            alertTriggeredAt: '',
            alertAcknowledged: false,
          });
        } else {
          await upsertWatchlistItem(user.uid, {
            symbol: sym,
            companyName: meta?.companyName || sym.replace(/\.(NS|BO)$/, ''),
            exchange: meta?.exchange || (sym.endsWith('.BO') ? 'BSE' : 'NSE'),
            sector: meta?.sector || 'Equities',
            targetAlertPrice: cleanPrice,
            alertDirection,
            alertTriggeredAt: '',
            alertAcknowledged: false,
            sortOrder: activeWatchlistItems.length,
          });
        }
      } else {
        setGuestWatchlist((prev) =>
          prev.map((w) =>
            w.symbol.toUpperCase() === sym
              ? {
                  ...w,
                  targetAlertPrice: cleanPrice,
                  alertDirection,
                  alertTriggeredAt: '',
                  alertAcknowledged: false,
                }
              : w
          )
        );
      }

      showToast(
        cleanPrice > 0
          ? `Price alert set on ${sym} (${alertDirection === 'ABOVE' ? '≥' : '≤'} ₹${cleanPrice.toLocaleString('en-IN')}).`
          : `Cleared price alert for ${sym}.`
      );
    },
    [user, cloudWatchlist, activeWatchlistItems.length, ensureCloudWatchlistSeeded, showToast]
  );

  const handleMarkWatchlistAlertTriggered = useCallback(
    async (symbol: string, triggeredAtIso: string) => {
      const sym = symbol.trim().toUpperCase();
      if (user) {
        const existing = cloudWatchlist.find((w) => w.symbol.toUpperCase() === sym);
        if (!existing || existing.alertTriggeredAt) return;
        await updateWatchlistItem(user.uid, existing.id, {
          alertTriggeredAt: triggeredAtIso,
          alertAcknowledged: false,
        });
      } else {
        setGuestWatchlist((prev) =>
          prev.map((w) =>
            w.symbol.toUpperCase() === sym && !w.alertTriggeredAt
              ? { ...w, alertTriggeredAt: triggeredAtIso, alertAcknowledged: false }
              : w
          )
        );
      }
    },
    [user, cloudWatchlist]
  );

  const handleAcknowledgeWatchlistAlerts = useCallback(
    async (symbols?: string[]) => {
      const targetSet = symbols ? new Set(symbols.map((s) => s.toUpperCase())) : null;
      if (user) {
        const toAck = cloudWatchlist.filter(
          (w) =>
            Boolean(w.alertTriggeredAt) &&
            !w.alertAcknowledged &&
            (!targetSet || targetSet.has(w.symbol.toUpperCase()))
        );
        await Promise.all(
          toAck.map((w) => updateWatchlistItem(user.uid, w.id, { alertAcknowledged: true }))
        );
      } else {
        setGuestWatchlist((prev) =>
          prev.map((w) =>
            w.alertTriggeredAt && (!targetSet || targetSet.has(w.symbol.toUpperCase()))
              ? { ...w, alertAcknowledged: true }
              : w
          )
        );
      }
    },
    [user, cloudWatchlist]
  );

  const handleRearmWatchlistAlert = useCallback(
    async (symbol: string) => {
      const sym = symbol.trim().toUpperCase();
      if (user) {
        const existing = cloudWatchlist.find((w) => w.symbol.toUpperCase() === sym);
        if (!existing) return;
        await updateWatchlistItem(user.uid, existing.id, {
          alertTriggeredAt: '',
          alertAcknowledged: false,
        });
      } else {
        setGuestWatchlist((prev) =>
          prev.map((w) =>
            w.symbol.toUpperCase() === sym
              ? { ...w, alertTriggeredAt: '', alertAcknowledged: false }
              : w
          )
        );
      }
      showToast(`Re-armed price alert for ${sym}.`);
    },
    [user, cloudWatchlist, showToast]
  );

  const handleAddObSymbolToWatchlist = async (
    symbol: string,
    companyName: string,
    sector: string,
    alertPrice?: number
  ) => {
    const exchange: Exchange = symbol.endsWith('.BO') ? 'BSE' : 'NSE';
    await handleAddWatchlistStock({
      symbol,
      companyName,
      exchange,
      sector,
      targetAlertPrice: alertPrice,
      alertDirection: 'BELOW',
    });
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
    activeWatchlistItems,
    activeWatchlistSymbols,
    isInWatchlist,
    handleSaveHolding,
    handleDeleteHolding,
    handleImportScreenshotHoldings,
    handleAddWatchlistStock,
    handleToggleWatchlist,
    handleRemoveWatchlistStock,
    handleMoveWatchlistItem,
    handleReorderWatchlist,
    handleSetWatchlistAlert,
    handleMarkWatchlistAlertTriggered,
    handleAcknowledgeWatchlistAlerts,
    handleRearmWatchlistAlert,
    handleAddObSymbolToWatchlist,
    seedDemoEquities,
    clearAllEquities,
  };
}
