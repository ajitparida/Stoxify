import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  MarketQuote,
  PriceAlertNotification,
  SavedObSetupRecord,
  WatchlistRecord,
} from '../types/market';

interface UsePriceAlertMonitorParams {
  watchlistItems: WatchlistRecord[];
  obSetups: SavedObSetupRecord[];
  quotes: Record<string, MarketQuote>;
  showToast: (message: string, type?: 'success' | 'error') => void;
  onMarkWatchlistTriggered: (symbol: string, triggeredAtIso: string) => Promise<void>;
  onAcknowledgeWatchlist: (symbols?: string[]) => Promise<void>;
}

export function isWatchlistTargetMet(
  item: WatchlistRecord,
  livePrice: number | undefined
): boolean {
  if (!livePrice || livePrice <= 0) return false;
  const target = item.targetAlertPrice ?? 0;
  if (target <= 0) return false;
  const direction = item.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE';
  return direction === 'BELOW' ? livePrice <= target : livePrice >= target;
}

export function usePriceAlertMonitor({
  watchlistItems,
  obSetups,
  quotes,
  showToast,
  onMarkWatchlistTriggered,
  onAcknowledgeWatchlist,
}: UsePriceAlertMonitorParams) {
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const [ackObIds, setAckObIds] = useState<Record<string, boolean>>({});

  // Evaluate live watchlist price alerts and emit once-per-trigger toast + persisted flag
  useEffect(() => {
    for (const item of watchlistItems) {
      const target = item.targetAlertPrice ?? 0;
      if (target <= 0) continue;
      const q = quotes[item.symbol];
      if (!q || q.price <= 0) continue;

      const hit = isWatchlistTargetMet(item, q.price);
      if (!hit || item.alertTriggeredAt) continue;

      const dir = item.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE';
      const dedupeKey = `${item.symbol}:${target}:${dir}`;
      if (notifiedKeysRef.current.has(dedupeKey)) continue;
      notifiedKeysRef.current.add(dedupeKey);

      const ticker = item.symbol.replace(/\.(NS|BO)$/, '');
      showToast(
        `Price Alert: ${ticker} crossed ${dir === 'ABOVE' ? 'above' : 'below'} ₹${target.toLocaleString('en-IN')} (LTP ₹${q.price.toLocaleString('en-IN')})`,
        'success'
      );
      void onMarkWatchlistTriggered(item.symbol, new Date().toISOString());
    }
  }, [watchlistItems, quotes, showToast, onMarkWatchlistTriggered]);

  // Also clear in-memory dedupe key when user clears or modifies a target
  useEffect(() => {
    const activeKeys = new Set(
      watchlistItems
        .filter((w) => (w.targetAlertPrice ?? 0) > 0 && !w.alertTriggeredAt)
        .map((w) => `${w.symbol}:${w.targetAlertPrice}:${w.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE'}`)
    );
    for (const key of Array.from(notifiedKeysRef.current)) {
      if (!activeKeys.has(key)) {
        notifiedKeysRef.current.delete(key);
      }
    }
  }, [watchlistItems]);

  const notifications = useMemo<PriceAlertNotification[]>(() => {
    const list: PriceAlertNotification[] = [];

    for (const item of watchlistItems) {
      const target = item.targetAlertPrice ?? 0;
      if (target <= 0) continue;
      const q = quotes[item.symbol];
      const livePrice = q?.price && q.price > 0 ? q.price : null;
      const dir = item.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE';
      const liveHit = livePrice !== null && isWatchlistTargetMet(item, livePrice);
      const isTriggered = Boolean(item.alertTriggeredAt) || liveHit;
      const distancePct =
        livePrice !== null && target > 0
          ? Number((((target - livePrice) / livePrice) * 100).toFixed(2))
          : null;

      list.push({
        id: `wl_${item.symbol}`,
        watchlistItemId: item.id,
        source: 'watchlist',
        symbol: item.symbol,
        ticker: item.symbol.replace(/\.(NS|BO)$/, ''),
        companyName: item.companyName || q?.shortName || item.symbol.replace(/\.(NS|BO)$/, ''),
        direction: dir,
        targetPrice: target,
        livePrice,
        status: isTriggered ? 'TRIGGERED' : 'ARMED',
        acknowledged: Boolean(item.alertAcknowledged),
        triggeredAt: item.alertTriggeredAt || (liveHit ? new Date().toISOString() : undefined),
        distancePct,
      });
    }

    for (const setup of obSetups) {
      if (setup.status !== 'WATCHING') continue;
      const q = quotes[setup.symbol];
      if (!q || q.price <= 0) continue;
      const insideZone = q.price >= setup.zoneLow * 0.995 && q.price <= setup.zoneHigh * 1.005;
      if (!insideZone) continue;

      const id = `ob_${setup.id}`;
      list.push({
        id,
        source: 'order_block',
        symbol: setup.symbol,
        ticker: setup.ticker,
        companyName: setup.companyName,
        direction: setup.bias === 'BEARISH' ? 'ABOVE' : 'BELOW',
        targetPrice: setup.entryPrice,
        livePrice: q.price,
        status: 'TRIGGERED',
        acknowledged: Boolean(ackObIds[id]),
        triggeredAt: new Date().toISOString(),
        distancePct: Number((((setup.entryPrice - q.price) / q.price) * 100).toFixed(2)),
      });
    }

    return list.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'TRIGGERED' ? -1 : 1;
      if (a.status === 'TRIGGERED' && a.acknowledged !== b.acknowledged) {
        return a.acknowledged ? 1 : -1;
      }
      const distA = Math.abs(a.distancePct ?? 999);
      const distB = Math.abs(b.distancePct ?? 999);
      return distA - distB;
    });
  }, [watchlistItems, obSetups, quotes, ackObIds]);

  const triggeredAlerts = useMemo(
    () => notifications.filter((n) => n.status === 'TRIGGERED'),
    [notifications]
  );

  const armedAlerts = useMemo(
    () => notifications.filter((n) => n.status === 'ARMED'),
    [notifications]
  );

  const unreadCount = useMemo(
    () => triggeredAlerts.filter((n) => !n.acknowledged).length,
    [triggeredAlerts]
  );

  const acknowledgeAll = async () => {
    const wlSymbols = triggeredAlerts
      .filter((a) => a.source === 'watchlist' && !a.acknowledged)
      .map((a) => a.symbol);
    if (wlSymbols.length > 0) {
      await onAcknowledgeWatchlist(wlSymbols);
    }
    const nextAck: Record<string, boolean> = { ...ackObIds };
    let changedOb = false;
    for (const a of triggeredAlerts) {
      if (a.source === 'order_block' && !nextAck[a.id]) {
        nextAck[a.id] = true;
        changedOb = true;
      }
    }
    if (changedOb) {
      setAckObIds(nextAck);
    }
  };

  return {
    notifications,
    triggeredAlerts,
    armedAlerts,
    unreadCount,
    acknowledgeAll,
  };
}
