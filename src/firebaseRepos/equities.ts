import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  Exchange,
  HoldingRecord,
  HoldingSource,
  WatchlistAlertDirection,
  WatchlistRecord,
} from '../types/market';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDate,
  sanitizeId,
  sanitizePositiveNumber,
  sanitizeSymbol,
  sanitizeText,
} from './core';

export function subscribeHoldings(
  userId: string,
  onData: (holdings: HoldingRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/holdings`;
  const q = query(collection(db, 'users', userId, 'holdings'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: HoldingRecord[] = snapshot.docs.map((d) => d.data() as HoldingRecord);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function createHolding(
  userId: string,
  input: {
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
    quantity: number;
    avgBuyPrice: number;
    buyDate: string;
    notes?: string;
    source: HoldingSource;
  }
): Promise<string> {
  const holdingId = sanitizeId(
    `${input.symbol.replace(/\./g, '_')}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `users/${userId}/holdings/${holdingId}`;

  const payload = {
    id: holdingId,
    userId,
    symbol: sanitizeSymbol(input.symbol),
    companyName: sanitizeText(input.companyName, 120),
    exchange: input.exchange,
    sector: sanitizeText(input.sector, 64, 'Equities'),
    quantity: sanitizePositiveNumber(input.quantity),
    avgBuyPrice: sanitizePositiveNumber(input.avgBuyPrice),
    buyDate: sanitizeDate(input.buyDate),
    notes: input.notes ? input.notes.trim().slice(0, 300) : '',
    source: input.source,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'holdings', holdingId), payload);
    return holdingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateHolding(
  userId: string,
  holdingId: string,
  patch: {
    quantity: number;
    avgBuyPrice: number;
    buyDate: string;
    sector: string;
    notes?: string;
  }
): Promise<void> {
  const path = `users/${userId}/holdings/${holdingId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'holdings', holdingId), {
      quantity: sanitizePositiveNumber(patch.quantity),
      avgBuyPrice: sanitizePositiveNumber(patch.avgBuyPrice),
      buyDate: sanitizeDate(patch.buyDate),
      sector: sanitizeText(patch.sector, 64, 'Equities'),
      notes: patch.notes ? patch.notes.trim().slice(0, 300) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteHolding(userId: string, holdingId: string): Promise<void> {
  const path = `users/${userId}/holdings/${holdingId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'holdings', holdingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchCreateHoldings(
  userId: string,
  items: Array<{
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
    quantity: number;
    avgBuyPrice: number;
    buyDate: string;
    notes?: string;
    source: HoldingSource;
  }>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/holdings`;
  const batch = writeBatch(db);
  const nowStamp = Date.now();

  items.forEach((input, idx) => {
    const holdingId = sanitizeId(
      `${input.symbol.replace(/\./g, '_')}_${nowStamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`
    );
    const ref = doc(db, 'users', userId, 'holdings', holdingId);
    batch.set(ref, {
      id: holdingId,
      userId,
      symbol: sanitizeSymbol(input.symbol),
      companyName: sanitizeText(input.companyName, 120),
      exchange: input.exchange,
      sector: sanitizeText(input.sector, 64, 'Equities'),
      quantity: sanitizePositiveNumber(input.quantity),
      avgBuyPrice: sanitizePositiveNumber(input.avgBuyPrice),
      buyDate: sanitizeDate(input.buyDate),
      notes: input.notes ? input.notes.trim().slice(0, 300) : '',
      source: input.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchDeleteHoldings(userId: string, holdingIds: string[]): Promise<void> {
  if (holdingIds.length === 0) return;
  const path = `users/${userId}/holdings`;
  for (let i = 0; i < holdingIds.length; i += 400) {
    const chunk = holdingIds.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.delete(doc(db, 'users', userId, 'holdings', id));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

export function subscribeWatchlist(
  userId: string,
  onData: (items: WatchlistRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/watchlist`;
  const q = query(collection(db, 'users', userId, 'watchlist'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: WatchlistRecord[] = snapshot.docs.map((d) => d.data() as WatchlistRecord);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

function clampSortOrder(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(Math.round(num), 10000);
}

export async function upsertWatchlistItem(
  userId: string,
  input: {
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
    targetAlertPrice?: number;
    alertDirection?: WatchlistAlertDirection;
    alertTriggeredAt?: string;
    alertAcknowledged?: boolean;
    sortOrder?: number;
  }
): Promise<void> {
  const itemId = sanitizeId(input.symbol.replace(/\./g, '_'));
  const path = `users/${userId}/watchlist/${itemId}`;
  const payload = {
    id: itemId,
    userId,
    symbol: sanitizeSymbol(input.symbol),
    companyName: sanitizeText(input.companyName, 120),
    exchange: input.exchange,
    sector: sanitizeText(input.sector, 64, 'Equities'),
    targetAlertPrice:
      typeof input.targetAlertPrice === 'number' && input.targetAlertPrice >= 0
        ? Math.min(Number(input.targetAlertPrice.toFixed(2)), 10000000)
        : 0,
    alertDirection: input.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE',
    alertTriggeredAt: typeof input.alertTriggeredAt === 'string' ? input.alertTriggeredAt.slice(0, 40) : '',
    alertAcknowledged: Boolean(input.alertAcknowledged),
    sortOrder: clampSortOrder(input.sortOrder, 0),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'watchlist', itemId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWatchlistItem(
  userId: string,
  itemId: string,
  patch: {
    targetAlertPrice?: number;
    alertDirection?: WatchlistAlertDirection;
    alertTriggeredAt?: string;
    alertAcknowledged?: boolean;
    sortOrder?: number;
    sector?: string;
  }
): Promise<void> {
  const path = `users/${userId}/watchlist/${itemId}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.targetAlertPrice === 'number') {
    payload.targetAlertPrice =
      patch.targetAlertPrice >= 0 ? Math.min(Number(patch.targetAlertPrice.toFixed(2)), 10000000) : 0;
  }
  if (patch.alertDirection === 'ABOVE' || patch.alertDirection === 'BELOW') {
    payload.alertDirection = patch.alertDirection;
  }
  if (typeof patch.alertTriggeredAt === 'string') {
    payload.alertTriggeredAt = patch.alertTriggeredAt.slice(0, 40);
  }
  if (typeof patch.alertAcknowledged === 'boolean') {
    payload.alertAcknowledged = patch.alertAcknowledged;
  }
  if (typeof patch.sortOrder === 'number') {
    payload.sortOrder = clampSortOrder(patch.sortOrder, 0);
  }
  if (typeof patch.sector === 'string') {
    payload.sector = sanitizeText(patch.sector, 64, 'Equities');
  }

  try {
    await updateDoc(doc(db, 'users', userId, 'watchlist', itemId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchUpsertWatchlistItems(
  userId: string,
  items: Array<{
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
    targetAlertPrice?: number;
    alertDirection?: WatchlistAlertDirection;
    sortOrder?: number;
  }>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/watchlist`;
  const batch = writeBatch(db);
  items.forEach((input, idx) => {
    const itemId = sanitizeId(input.symbol.replace(/\./g, '_'));
    batch.set(doc(db, 'users', userId, 'watchlist', itemId), {
      id: itemId,
      userId,
      symbol: sanitizeSymbol(input.symbol),
      companyName: sanitizeText(input.companyName, 120),
      exchange: input.exchange,
      sector: sanitizeText(input.sector, 64, 'Equities'),
      targetAlertPrice:
        typeof input.targetAlertPrice === 'number' && input.targetAlertPrice >= 0
          ? Math.min(Number(input.targetAlertPrice.toFixed(2)), 10000000)
          : 0,
      alertDirection: input.alertDirection === 'BELOW' ? 'BELOW' : 'ABOVE',
      alertTriggeredAt: '',
      alertAcknowledged: false,
      sortOrder: clampSortOrder(input.sortOrder ?? idx, idx),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function batchReorderWatchlistItems(
  userId: string,
  orderedIds: string[]
): Promise<void> {
  if (orderedIds.length === 0) return;
  const path = `users/${userId}/watchlist`;
  const batch = writeBatch(db);
  orderedIds.forEach((itemId, idx) => {
    batch.update(doc(db, 'users', userId, 'watchlist', sanitizeId(itemId)), {
      sortOrder: clampSortOrder(idx, idx),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeWatchlistItem(userId: string, itemId: string): Promise<void> {
  const path = `users/${userId}/watchlist/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'watchlist', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
