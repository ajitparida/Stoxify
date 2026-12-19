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
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ObJournalEntryRecord,
  ObJournalSetupType,
  ObSetupStatus,
  ObTimeframe,
  SavedObSetupRecord,
} from '../types/market';
import {
  clampFirestoreNum,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDate,
  sanitizeId,
  sanitizeSymbol,
  sanitizeText,
} from './core';

function sanitizeObTimeframe(tf: ObTimeframe): ObTimeframe {
  return (['5m', '15m', '1h', '1d'] as const).includes(tf) ? tf : '15m';
}

function sanitizeObPrice(val: number): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0.01;
  return Number(Math.min(10000000, Math.max(0.01, n)).toFixed(2));
}

export function subscribeObSetups(
  userId: string,
  onData: (setups: SavedObSetupRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/obSetups`;
  const q = query(collection(db, 'users', userId, 'obSetups'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedObSetupRecord[] = snapshot.docs.map((d) => d.data() as SavedObSetupRecord);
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

export async function createObSetup(
  userId: string,
  input: {
    symbol: string;
    ticker: string;
    companyName: string;
    sector: string;
    timeframe: ObTimeframe;
    bias: 'BULLISH' | 'BEARISH';
    zoneLow: number;
    zoneHigh: number;
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    riskReward: number;
    setupTag: string;
    notes?: string;
    status?: ObSetupStatus;
  }
): Promise<string> {
  const cleanSymbol = sanitizeSymbol(input.symbol);
  const setupId = sanitizeId(
    `obs_${cleanSymbol.replace(/[^A-Z0-9]/g, '')}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `users/${userId}/obSetups/${setupId}`;
  const zLow = sanitizeObPrice(Math.min(input.zoneLow, input.zoneHigh));
  const zHigh = sanitizeObPrice(Math.max(input.zoneLow, input.zoneHigh));

  const payload = {
    id: setupId,
    userId,
    symbol: cleanSymbol,
    ticker: sanitizeText(input.ticker, 24, cleanSymbol.replace(/\.(NS|BO)$/, '')),
    companyName: sanitizeText(input.companyName, 120, cleanSymbol),
    sector: sanitizeText(input.sector, 60, 'NSE F&O'),
    timeframe: sanitizeObTimeframe(input.timeframe),
    bias: input.bias === 'BEARISH' ? ('BEARISH' as const) : ('BULLISH' as const),
    zoneLow: zLow,
    zoneHigh: zHigh,
    entryPrice: sanitizeObPrice(input.entryPrice),
    stopLoss: sanitizeObPrice(input.stopLoss),
    targetPrice: sanitizeObPrice(input.targetPrice),
    riskReward: clampFirestoreNum(Number(input.riskReward) || 2, 0, 100, 2),
    setupTag: sanitizeText(input.setupTag, 80, 'Order Block Retest'),
    notes: (input.notes || '').trim().slice(0, 500),
    status: (['WATCHING', 'TRIGGERED', 'COMPLETED', 'INVALIDATED'] as const).includes(
      input.status ?? 'WATCHING'
    )
      ? (input.status ?? 'WATCHING')
      : ('WATCHING' as const),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'obSetups', setupId), payload);
    return setupId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateObSetup(
  userId: string,
  setupId: string,
  patch: {
    status?: ObSetupStatus;
    notes?: string;
    entryPrice?: number;
    stopLoss?: number;
    targetPrice?: number;
    riskReward?: number;
    setupTag?: string;
  }
): Promise<void> {
  const path = `users/${userId}/obSetups/${setupId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.status !== undefined) {
    updatePayload.status = (['WATCHING', 'TRIGGERED', 'COMPLETED', 'INVALIDATED'] as const).includes(
      patch.status
    )
      ? patch.status
      : 'WATCHING';
  }
  if (patch.notes !== undefined) updatePayload.notes = patch.notes.trim().slice(0, 500);
  if (patch.entryPrice !== undefined) updatePayload.entryPrice = sanitizeObPrice(patch.entryPrice);
  if (patch.stopLoss !== undefined) updatePayload.stopLoss = sanitizeObPrice(patch.stopLoss);
  if (patch.targetPrice !== undefined) updatePayload.targetPrice = sanitizeObPrice(patch.targetPrice);
  if (patch.riskReward !== undefined) {
    updatePayload.riskReward = clampFirestoreNum(Number(patch.riskReward) || 0, 0, 100, 2);
  }
  if (patch.setupTag !== undefined) {
    updatePayload.setupTag = sanitizeText(patch.setupTag, 80, 'Order Block Retest');
  }

  try {
    await updateDoc(doc(db, 'users', userId, 'obSetups', setupId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteObSetup(userId: string, setupId: string): Promise<void> {
  const path = `users/${userId}/obSetups/${setupId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'obSetups', setupId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeObJournal(
  userId: string,
  onData: (entries: ObJournalEntryRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/obJournal`;
  const q = query(collection(db, 'users', userId, 'obJournal'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ObJournalEntryRecord[] = snapshot.docs.map(
        (d) => d.data() as ObJournalEntryRecord
      );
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

export async function createObJournalEntry(
  userId: string,
  input: {
    symbol: string;
    ticker: string;
    companyName: string;
    direction: 'LONG' | 'SHORT';
    timeframe: ObTimeframe;
    setupType: ObJournalSetupType;
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    exitPrice: number | null;
    quantity: number;
    status: 'OPEN' | 'CLOSED';
    realizedPnl: number;
    rMultiple: number;
    entryDate: string;
    exitDate?: string;
    thesis?: string;
    lesson?: string;
  }
): Promise<string> {
  const cleanSymbol = sanitizeSymbol(input.symbol);
  const entryId = sanitizeId(
    `obj_${cleanSymbol.replace(/[^A-Z0-9]/g, '')}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `users/${userId}/obJournal/${entryId}`;

  const payload = {
    id: entryId,
    userId,
    symbol: cleanSymbol,
    ticker: sanitizeText(input.ticker, 24, cleanSymbol.replace(/\.(NS|BO)$/, '')),
    companyName: sanitizeText(input.companyName, 120, cleanSymbol),
    direction: input.direction === 'SHORT' ? ('SHORT' as const) : ('LONG' as const),
    timeframe: sanitizeObTimeframe(input.timeframe),
    setupType: (['BULLISH_OB', 'BEARISH_OB', 'LIQUIDITY_SWEEP', 'FVG_BOS'] as const).includes(
      input.setupType
    )
      ? input.setupType
      : ('BULLISH_OB' as const),
    entryPrice: sanitizeObPrice(input.entryPrice),
    stopLoss: sanitizeObPrice(input.stopLoss),
    targetPrice: sanitizeObPrice(input.targetPrice),
    exitPrice:
      typeof input.exitPrice === 'number' && Number.isFinite(input.exitPrice) && input.exitPrice > 0
        ? sanitizeObPrice(input.exitPrice)
        : null,
    quantity: clampFirestoreNum(Math.max(1, Number(input.quantity) || 1), 1, 10000000, 2),
    status: input.status === 'CLOSED' ? ('CLOSED' as const) : ('OPEN' as const),
    realizedPnl: clampFirestoreNum(Number(input.realizedPnl) || 0, -1000000000, 1000000000, 2),
    rMultiple: clampFirestoreNum(Number(input.rMultiple) || 0, -100, 100, 2),
    entryDate: sanitizeDate(input.entryDate),
    exitDate: (input.exitDate || '').trim().slice(0, 20),
    thesis: (input.thesis || '').trim().slice(0, 600),
    lesson: (input.lesson || '').trim().slice(0, 600),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'obJournal', entryId), payload);
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateObJournalEntry(
  userId: string,
  entryId: string,
  patch: {
    entryPrice?: number;
    stopLoss?: number;
    targetPrice?: number;
    exitPrice?: number | null;
    quantity?: number;
    status?: 'OPEN' | 'CLOSED';
    realizedPnl?: number;
    rMultiple?: number;
    exitDate?: string;
    thesis?: string;
    lesson?: string;
  }
): Promise<void> {
  const path = `users/${userId}/obJournal/${entryId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.entryPrice !== undefined) updatePayload.entryPrice = sanitizeObPrice(patch.entryPrice);
  if (patch.stopLoss !== undefined) updatePayload.stopLoss = sanitizeObPrice(patch.stopLoss);
  if (patch.targetPrice !== undefined) updatePayload.targetPrice = sanitizeObPrice(patch.targetPrice);
  if (patch.exitPrice !== undefined) {
    updatePayload.exitPrice =
      typeof patch.exitPrice === 'number' && Number.isFinite(patch.exitPrice) && patch.exitPrice > 0
        ? sanitizeObPrice(patch.exitPrice)
        : null;
  }
  if (patch.quantity !== undefined) {
    updatePayload.quantity = clampFirestoreNum(
      Math.max(1, Number(patch.quantity) || 1),
      1,
      10000000,
      2
    );
  }
  if (patch.status !== undefined) {
    updatePayload.status = patch.status === 'CLOSED' ? 'CLOSED' : 'OPEN';
  }
  if (patch.realizedPnl !== undefined) {
    updatePayload.realizedPnl = clampFirestoreNum(
      Number(patch.realizedPnl) || 0,
      -1000000000,
      1000000000,
      2
    );
  }
  if (patch.rMultiple !== undefined) {
    updatePayload.rMultiple = clampFirestoreNum(Number(patch.rMultiple) || 0, -100, 100, 2);
  }
  if (patch.exitDate !== undefined) updatePayload.exitDate = patch.exitDate.trim().slice(0, 20);
  if (patch.thesis !== undefined) updatePayload.thesis = patch.thesis.trim().slice(0, 600);
  if (patch.lesson !== undefined) updatePayload.lesson = patch.lesson.trim().slice(0, 600);

  try {
    await updateDoc(doc(db, 'users', userId, 'obJournal', entryId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteObJournalEntry(userId: string, entryId: string): Promise<void> {
  const path = `users/${userId}/obJournal/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'obJournal', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
