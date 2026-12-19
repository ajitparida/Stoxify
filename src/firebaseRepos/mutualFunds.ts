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
  MfBasketRebalanceMode,
  MfBasketTemplateId,
  MfHoldingSource,
  MfMarketRegime,
  MfOptionType,
  MfPlanType,
  MutualFundHoldingRecord,
  SavedSipBasketRecord,
  SavedSipBasketSleeve,
} from '../types/market';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDate,
  sanitizeId,
  sanitizePositiveNumber,
  sanitizeSchemeCode,
  sanitizeText,
} from './core';

export function subscribeMutualFunds(
  userId: string,
  onData: (items: MutualFundHoldingRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/mutualFunds`;
  const q = query(collection(db, 'users', userId, 'mutualFunds'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: MutualFundHoldingRecord[] = snapshot.docs.map(
        (d) => d.data() as MutualFundHoldingRecord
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

export async function createMutualFundHolding(
  userId: string,
  input: {
    schemeCode: string;
    schemeName: string;
    fundHouse: string;
    category: string;
    planType: MfPlanType;
    optionType: MfOptionType;
    units: number;
    avgNav: number;
    purchaseDate: string;
    isSip: boolean;
    monthlySipAmount?: number;
    folioNumber?: string;
    source: MfHoldingSource;
  }
): Promise<string> {
  const fundHoldingId = sanitizeId(
    `mf_${sanitizeSchemeCode(input.schemeCode)}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `users/${userId}/mutualFunds/${fundHoldingId}`;

  const payload = {
    id: fundHoldingId,
    userId,
    schemeCode: sanitizeSchemeCode(input.schemeCode),
    schemeName: sanitizeText(input.schemeName, 180),
    fundHouse: sanitizeText(input.fundHouse, 100, 'Indian Mutual Fund'),
    category: sanitizeText(input.category, 80, 'Equity Scheme'),
    planType: input.planType === 'Regular' ? 'Regular' : 'Direct',
    optionType: input.optionType === 'IDCW' ? 'IDCW' : 'Growth',
    units: sanitizePositiveNumber(input.units),
    avgNav: Math.min(sanitizePositiveNumber(input.avgNav), 1000000),
    purchaseDate: sanitizeDate(input.purchaseDate),
    isSip: Boolean(input.isSip),
    monthlySipAmount:
      typeof input.monthlySipAmount === 'number' && input.monthlySipAmount > 0
        ? Math.min(Number(input.monthlySipAmount.toFixed(2)), 10000000)
        : 0,
    folioNumber: input.folioNumber ? input.folioNumber.trim().slice(0, 40) : '',
    source: input.source,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'mutualFunds', fundHoldingId), payload);
    return fundHoldingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMutualFundHolding(
  userId: string,
  fundHoldingId: string,
  patch: {
    units: number;
    avgNav: number;
    purchaseDate: string;
    isSip: boolean;
    monthlySipAmount?: number;
    folioNumber?: string;
  }
): Promise<void> {
  const path = `users/${userId}/mutualFunds/${fundHoldingId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'mutualFunds', fundHoldingId), {
      units: sanitizePositiveNumber(patch.units),
      avgNav: Math.min(sanitizePositiveNumber(patch.avgNav), 1000000),
      purchaseDate: sanitizeDate(patch.purchaseDate),
      isSip: Boolean(patch.isSip),
      monthlySipAmount:
        typeof patch.monthlySipAmount === 'number' && patch.monthlySipAmount > 0
          ? Math.min(Number(patch.monthlySipAmount.toFixed(2)), 10000000)
          : 0,
      folioNumber: patch.folioNumber ? patch.folioNumber.trim().slice(0, 40) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMutualFundHolding(
  userId: string,
  fundHoldingId: string
): Promise<void> {
  const path = `users/${userId}/mutualFunds/${fundHoldingId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'mutualFunds', fundHoldingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchCreateMutualFundHoldings(
  userId: string,
  items: Array<{
    schemeCode: string;
    schemeName: string;
    fundHouse: string;
    category: string;
    planType: MfPlanType;
    optionType: MfOptionType;
    units: number;
    avgNav: number;
    purchaseDate: string;
    isSip: boolean;
    monthlySipAmount?: number;
    folioNumber?: string;
    source: MfHoldingSource;
  }>
): Promise<void> {
  if (items.length === 0) return;
  const path = `users/${userId}/mutualFunds`;
  const batch = writeBatch(db);
  const nowStamp = Date.now();

  items.forEach((input, idx) => {
    const schemeCode = sanitizeSchemeCode(input.schemeCode);
    const fundHoldingId = sanitizeId(
      `mf_${schemeCode}_${nowStamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`
    );
    const ref = doc(db, 'users', userId, 'mutualFunds', fundHoldingId);
    batch.set(ref, {
      id: fundHoldingId,
      userId,
      schemeCode,
      schemeName: sanitizeText(input.schemeName, 180),
      fundHouse: sanitizeText(input.fundHouse, 100, 'Indian Mutual Fund'),
      category: sanitizeText(input.category, 80, 'Equity Scheme'),
      planType: input.planType === 'Regular' ? 'Regular' : 'Direct',
      optionType: input.optionType === 'IDCW' ? 'IDCW' : 'Growth',
      units: sanitizePositiveNumber(input.units),
      avgNav: Math.min(sanitizePositiveNumber(input.avgNav), 1000000),
      purchaseDate: sanitizeDate(input.purchaseDate),
      isSip: Boolean(input.isSip),
      monthlySipAmount:
        typeof input.monthlySipAmount === 'number' && input.monthlySipAmount > 0
          ? Math.min(Number(input.monthlySipAmount.toFixed(2)), 10000000)
          : 0,
      folioNumber: input.folioNumber ? input.folioNumber.trim().slice(0, 40) : '',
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

export async function batchDeleteMutualFundHoldings(
  userId: string,
  fundHoldingIds: string[]
): Promise<void> {
  if (fundHoldingIds.length === 0) return;
  const path = `users/${userId}/mutualFunds`;
  for (let i = 0; i < fundHoldingIds.length; i += 400) {
    const chunk = fundHoldingIds.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.delete(doc(db, 'users', userId, 'mutualFunds', id));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

function sanitizeSipBasketSleeves(sleeves: SavedSipBasketSleeve[]): SavedSipBasketSleeve[] {
  const validKeys = new Set([
    'nifty50',
    'niftyNext50',
    'midcap150',
    'smallcap250',
    'gold',
    'debt',
    'custom',
  ]);
  const validAssets = new Set(['Equity', 'Gold', 'Debt']);
  const cleaned = sleeves
    .slice(0, 8)
    .map((s) => ({
      sleeveKey: validKeys.has(s.sleeveKey) ? s.sleeveKey : ('custom' as const),
      label: sanitizeText(s.label, 64, 'Custom Sleeve'),
      assetClass: validAssets.has(s.assetClass) ? s.assetClass : ('Equity' as const),
      schemeCode: sanitizeSchemeCode(s.schemeCode),
      schemeName: sanitizeText(s.schemeName, 180, 'Direct Mutual Fund'),
      targetWeightPct: Number(Math.max(0, Math.min(100, Number(s.targetWeightPct) || 0)).toFixed(2)),
      color: sanitizeText(s.color || '#0284c7', 24, '#0284c7'),
    }))
    .filter((s) => s.targetWeightPct > 0);

  if (cleaned.length > 0) return cleaned;
  return [
    {
      sleeveKey: 'nifty50',
      label: 'Nifty 50',
      assetClass: 'Equity',
      schemeCode: '120716',
      schemeName: 'UTI Nifty 50 Index Fund - Direct Plan - Growth',
      targetWeightPct: 100,
      color: '#059669',
    },
  ];
}

export function subscribeSipBaskets(
  userId: string,
  onData: (baskets: SavedSipBasketRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/sipBaskets`;
  const q = query(collection(db, 'users', userId, 'sipBaskets'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedSipBasketRecord[] = snapshot.docs.map(
        (d) => d.data() as SavedSipBasketRecord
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

export async function createSipBasket(
  userId: string,
  input: {
    name: string;
    templateId: MfBasketTemplateId;
    investmentMode: 'SIP' | 'LUMPSUM';
    monthlyAmount: number;
    sipDay: number;
    rebalanceMode: MfBasketRebalanceMode;
    status?: 'ACTIVE' | 'PAUSED';
    sleeves: SavedSipBasketSleeve[];
    lastRebalancedRegime: MfMarketRegime;
    lastRebalancedDate?: string;
  }
): Promise<string> {
  const basketId = sanitizeId(
    `sip_${input.templateId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const path = `users/${userId}/sipBaskets/${basketId}`;

  const payload = {
    id: basketId,
    userId,
    name: sanitizeText(input.name, 100, 'Dynamic SIP Basket'),
    templateId: (['long_term', 'mid_term', 'short_term', 'custom'] as const).includes(
      input.templateId
    )
      ? input.templateId
      : 'custom',
    investmentMode: input.investmentMode === 'LUMPSUM' ? ('LUMPSUM' as const) : ('SIP' as const),
    monthlyAmount: Math.max(500, Math.min(100000000, Math.round(Number(input.monthlyAmount) || 10000))),
    sipDay: Math.max(1, Math.min(28, Math.round(Number(input.sipDay) || 5))),
    rebalanceMode:
      input.rebalanceMode === 'STATIC' ? ('STATIC' as const) : ('DYNAMIC_MONTHLY' as const),
    status: input.status === 'PAUSED' ? ('PAUSED' as const) : ('ACTIVE' as const),
    sleeves: sanitizeSipBasketSleeves(input.sleeves),
    lastRebalancedRegime: (['BULL', 'SIDEWAYS', 'DEFENSIVE'] as const).includes(
      input.lastRebalancedRegime
    )
      ? input.lastRebalancedRegime
      : 'BULL',
    lastRebalancedDate: sanitizeDate(input.lastRebalancedDate),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', userId, 'sipBaskets', basketId), payload);
    return basketId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSipBasket(
  userId: string,
  basketId: string,
  patch: {
    name?: string;
    investmentMode?: 'SIP' | 'LUMPSUM';
    monthlyAmount?: number;
    sipDay?: number;
    rebalanceMode?: MfBasketRebalanceMode;
    status?: 'ACTIVE' | 'PAUSED';
    sleeves?: SavedSipBasketSleeve[];
    lastRebalancedRegime?: MfMarketRegime;
    lastRebalancedDate?: string;
  }
): Promise<void> {
  const path = `users/${userId}/sipBaskets/${basketId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.name !== undefined) {
    updatePayload.name = sanitizeText(patch.name, 100, 'Dynamic SIP Basket');
  }
  if (patch.investmentMode !== undefined) {
    updatePayload.investmentMode = patch.investmentMode === 'LUMPSUM' ? 'LUMPSUM' : 'SIP';
  }
  if (patch.monthlyAmount !== undefined) {
    updatePayload.monthlyAmount = Math.max(
      500,
      Math.min(100000000, Math.round(Number(patch.monthlyAmount) || 10000))
    );
  }
  if (patch.sipDay !== undefined) {
    updatePayload.sipDay = Math.max(1, Math.min(28, Math.round(Number(patch.sipDay) || 5)));
  }
  if (patch.rebalanceMode !== undefined) {
    updatePayload.rebalanceMode = patch.rebalanceMode === 'STATIC' ? 'STATIC' : 'DYNAMIC_MONTHLY';
  }
  if (patch.status !== undefined) {
    updatePayload.status = patch.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE';
  }
  if (patch.sleeves !== undefined) {
    updatePayload.sleeves = sanitizeSipBasketSleeves(patch.sleeves);
  }
  if (patch.lastRebalancedRegime !== undefined) {
    updatePayload.lastRebalancedRegime = (['BULL', 'SIDEWAYS', 'DEFENSIVE'] as const).includes(
      patch.lastRebalancedRegime
    )
      ? patch.lastRebalancedRegime
      : 'BULL';
  }
  if (patch.lastRebalancedDate !== undefined) {
    updatePayload.lastRebalancedDate = sanitizeDate(patch.lastRebalancedDate);
  }

  try {
    await updateDoc(doc(db, 'users', userId, 'sipBaskets', basketId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSipBasket(userId: string, basketId: string): Promise<void> {
  const path = `users/${userId}/sipBaskets/${basketId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'sipBaskets', basketId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
