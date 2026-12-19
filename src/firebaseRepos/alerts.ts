import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  CorporateAlertCategory,
  CorporateAlertImpact,
  CorporateAlertPrefsRecord,
  SavedCorporateAlertRecord,
} from '../types/market';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeId,
  sanitizeSymbol,
  sanitizeText,
} from './core';

const VALID_ALERT_CATEGORIES: CorporateAlertCategory[] = [
  'EARNINGS',
  'DIVIDEND',
  'SPLIT',
  'BONUS',
  'BUYBACK',
];

function sanitizeAlertSymbolsList(symbols: string[]): string[] {
  return Array.from(
    new Set(
      (symbols || [])
        .map((s) => sanitizeSymbol(s))
        .filter((s) => s.length >= 1 && s.length <= 32)
    )
  ).slice(0, 50);
}

function sanitizeAlertCategories(categories: CorporateAlertCategory[]): CorporateAlertCategory[] {
  const filtered = Array.from(
    new Set((categories || []).filter((c) => VALID_ALERT_CATEGORIES.includes(c)))
  ).slice(0, 5);
  return filtered.length > 0 ? filtered : [...VALID_ALERT_CATEGORIES];
}

function sanitizeWhatsAppPhone(raw: string): string {
  const digits = (raw || '').replace(/[^\d]/g, '').slice(0, 20);
  return /^[1-9][0-9]{7,14}$/.test(digits) ? digits : '';
}

export function subscribeCorporateAlertPrefs(
  userId: string,
  onData: (prefs: CorporateAlertPrefsRecord | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/alertPrefs/default`;
  return onSnapshot(
    doc(db, 'users', userId, 'alertPrefs', 'default'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as CorporateAlertPrefsRecord) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function saveCorporateAlertPrefs(
  userId: string,
  input: {
    autoSyncPortfolio: boolean;
    autoSyncWatchlist: boolean;
    customSymbols: string[];
    mutedSymbols: string[];
    enabledCategories: CorporateAlertCategory[];
    whatsappPhone: string;
    whatsappDeliveryMode: 'text' | 'template';
    whatsappTemplateName: string;
    autoDispatchWhatsApp: boolean;
  }
): Promise<void> {
  const prefRef = doc(db, 'users', userId, 'alertPrefs', 'default');
  const path = `users/${userId}/alertPrefs/default`;

  const mutableFields = {
    autoSyncPortfolio: Boolean(input.autoSyncPortfolio),
    autoSyncWatchlist: Boolean(input.autoSyncWatchlist),
    customSymbols: sanitizeAlertSymbolsList(input.customSymbols),
    mutedSymbols: sanitizeAlertSymbolsList(input.mutedSymbols),
    enabledCategories: sanitizeAlertCategories(input.enabledCategories),
    whatsappPhone: sanitizeWhatsAppPhone(input.whatsappPhone),
    whatsappDeliveryMode:
      input.whatsappDeliveryMode === 'template' ? ('template' as const) : ('text' as const),
    whatsappTemplateName: (input.whatsappTemplateName || 'hello_world').trim().slice(0, 64),
    autoDispatchWhatsApp: Boolean(input.autoDispatchWhatsApp),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(prefRef);
    if (existingSnap.exists()) {
      await updateDoc(prefRef, mutableFields);
    } else {
      await setDoc(prefRef, {
        id: 'default',
        userId,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeSavedCorporateAlerts(
  userId: string,
  onData: (alerts: SavedCorporateAlertRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/savedAlerts`;
  const q = query(collection(db, 'users', userId, 'savedAlerts'), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedCorporateAlertRecord[] = snapshot.docs
        .map((d) => d.data() as SavedCorporateAlertRecord)
        .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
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

export async function upsertSavedCorporateAlert(
  userId: string,
  input: {
    id: string;
    symbol: string;
    ticker: string;
    companyName: string;
    category: CorporateAlertCategory;
    impact: CorporateAlertImpact;
    headline: string;
    summary: string;
    keyMetricText: string;
    publishedAt: string;
    filingUrl: string;
    whatsappStatus?: 'NONE' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
    whatsappMessageId?: string;
  }
): Promise<string> {
  const alertId = sanitizeId(input.id || `al_${Date.now()}`);
  const alertRef = doc(db, 'users', userId, 'savedAlerts', alertId);
  const path = `users/${userId}/savedAlerts/${alertId}`;

  const cleanSymbol = sanitizeSymbol(input.symbol);
  const validStatus = (['NONE', 'SENT', 'DELIVERED', 'READ', 'FAILED'] as const).includes(
    input.whatsappStatus || 'NONE'
  )
    ? (input.whatsappStatus || 'NONE')
    : 'NONE';

  try {
    const existingSnap = await getDoc(alertRef);
    if (existingSnap.exists()) {
      await updateDoc(alertRef, {
        summary: sanitizeText(input.summary, 600, 'Corporate disclosure summary'),
        keyMetricText: (input.keyMetricText || '').trim().slice(0, 160),
        whatsappStatus: validStatus,
        whatsappMessageId: (input.whatsappMessageId || '').trim().slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(alertRef, {
        id: alertId,
        userId,
        symbol: cleanSymbol,
        ticker: sanitizeText(input.ticker, 24, cleanSymbol.replace(/\.(NS|BO)$/, '')),
        companyName: sanitizeText(input.companyName, 120, cleanSymbol),
        category: VALID_ALERT_CATEGORIES.includes(input.category) ? input.category : 'EARNINGS',
        impact: (['POSITIVE', 'NEUTRAL', 'NEGATIVE'] as const).includes(input.impact)
          ? input.impact
          : 'NEUTRAL',
        headline: sanitizeText(input.headline, 200, 'Corporate Disclosure'),
        summary: sanitizeText(input.summary, 600, 'Corporate disclosure summary'),
        keyMetricText: (input.keyMetricText || '').trim().slice(0, 160),
        publishedAt: sanitizeText(input.publishedAt || new Date().toISOString(), 40),
        filingUrl: (input.filingUrl || '').trim().slice(0, 300),
        whatsappStatus: validStatus,
        whatsappMessageId: (input.whatsappMessageId || '').trim().slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return alertId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSavedCorporateAlert(userId: string, alertId: string): Promise<void> {
  const path = `users/${userId}/savedAlerts/${alertId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'savedAlerts', alertId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
