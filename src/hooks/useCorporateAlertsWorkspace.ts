import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  deleteSavedCorporateAlert,
  saveCorporateAlertPrefs,
  subscribeCorporateAlertPrefs,
  subscribeSavedCorporateAlerts,
  upsertSavedCorporateAlert,
} from '../firebase';
import type {
  CorporateAlertItem,
  CorporateAlertPrefsRecord,
  SavedCorporateAlertRecord,
} from '../types/market';
import {
  buildKeyMetricSummary,
  DEFAULT_CORPORATE_ALERT_PREFS,
  type CorporateAlertPrefsDraft,
} from '../utils/corporateAlertHelpers';

type ShowToastFn = (message: string, type?: 'success' | 'error') => void;

export function useCorporateAlertsWorkspace(
  user: User | null,
  authReady: boolean,
  showToast: ShowToastFn
) {
  const [cloudAlertPrefs, setCloudAlertPrefs] = useState<CorporateAlertPrefsRecord | null>(null);
  const [cloudSavedAlerts, setCloudSavedAlerts] = useState<SavedCorporateAlertRecord[]>([]);
  const [guestAlertPrefs, setGuestAlertPrefs] = useState<CorporateAlertPrefsDraft>(() => {
    try {
      const raw = window.localStorage.getItem('stoxify_guest_alert_prefs');
      if (raw) {
        return {
          ...DEFAULT_CORPORATE_ALERT_PREFS,
          ...(JSON.parse(raw) as Partial<CorporateAlertPrefsDraft>),
        };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_CORPORATE_ALERT_PREFS;
  });
  const [guestSavedAlerts, setGuestSavedAlerts] = useState<SavedCorporateAlertRecord[]>(() => {
    try {
      const raw = window.localStorage.getItem('stoxify_guest_saved_alerts');
      if (raw) return JSON.parse(raw) as SavedCorporateAlertRecord[];
    } catch {
      // ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    if (!authReady || !user) {
      setCloudAlertPrefs(null);
      setCloudSavedAlerts([]);
      return;
    }

    const unsubAlertPrefs = subscribeCorporateAlertPrefs(
      user.uid,
      (prefsData) => setCloudAlertPrefs(prefsData),
      (err) => {
        console.error(err);
        showToast('Unable to sync corporate alert preferences.', 'error');
      }
    );

    const unsubSavedAlerts = subscribeSavedCorporateAlerts(
      user.uid,
      (items) => setCloudSavedAlerts(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync saved corporate alerts.', 'error');
      }
    );

    return () => {
      unsubAlertPrefs();
      unsubSavedAlerts();
    };
  }, [authReady, user, showToast]);

  const activeAlertPrefs = user
    ? cloudAlertPrefs ?? DEFAULT_CORPORATE_ALERT_PREFS
    : guestAlertPrefs;
  const activeSavedAlerts = user ? cloudSavedAlerts : guestSavedAlerts;

  const handleSaveAlertPrefs = async (next: CorporateAlertPrefsDraft) => {
    if (user) {
      await saveCorporateAlertPrefs(user.uid, next);
    } else {
      setGuestAlertPrefs(next);
      try {
        window.localStorage.setItem('stoxify_guest_alert_prefs', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleSaveCorporateAlert = async (
    alert: CorporateAlertItem,
    whatsappMeta?: {
      status: 'NONE' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
      messageId?: string;
    }
  ) => {
    const payload = {
      id: alert.id,
      symbol: alert.symbol,
      ticker: alert.ticker,
      companyName: alert.companyName,
      category: alert.category,
      impact: alert.impact,
      headline: alert.headline,
      summary: alert.beginnerSummary || alert.proSummary,
      keyMetricText: buildKeyMetricSummary(alert),
      publishedAt: alert.publishedAt,
      filingUrl: alert.filingUrl || '',
      whatsappStatus: whatsappMeta?.status || ('NONE' as const),
      whatsappMessageId: whatsappMeta?.messageId || '',
    };

    if (user) {
      await upsertSavedCorporateAlert(user.uid, payload);
    } else {
      setGuestSavedAlerts((prev) => {
        const nextRec: SavedCorporateAlertRecord = { ...payload, userId: 'guest' };
        const filtered = prev.filter((item) => item.id !== nextRec.id);
        const updated = [nextRec, ...filtered];
        try {
          window.localStorage.setItem('stoxify_guest_saved_alerts', JSON.stringify(updated));
        } catch {
          // ignore storage errors
        }
        return updated;
      });
    }
  };

  const handleDeleteSavedCorporateAlert = async (alertId: string) => {
    if (user) {
      await deleteSavedCorporateAlert(user.uid, alertId);
    } else {
      setGuestSavedAlerts((prev) => {
        const updated = prev.filter((item) => item.id !== alertId);
        try {
          window.localStorage.setItem('stoxify_guest_saved_alerts', JSON.stringify(updated));
        } catch {
          // ignore storage errors
        }
        return updated;
      });
    }
  };

  return {
    activeAlertPrefs,
    activeSavedAlerts,
    handleSaveAlertPrefs,
    handleSaveCorporateAlert,
    handleDeleteSavedCorporateAlert,
  };
}
