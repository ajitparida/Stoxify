import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  createObJournalEntry,
  createObSetup,
  deleteObJournalEntry,
  deleteObSetup,
  subscribeObJournal,
  subscribeObSetups,
  updateObJournalEntry,
  updateObSetup,
} from '../firebase';
import type {
  ObJournalEntryRecord,
  ObJournalSetupType,
  ObScanResponse,
  ObSetupStatus,
  ObTimeframe,
  SavedObSetupRecord,
} from '../types/market';
import type { WorkspaceTab } from './useWorkspaceRoute';
import { apiFetch } from '../utils/apiClient';

type ShowToastFn = (message: string, type?: 'success' | 'error') => void;

interface UseOrderBlocksWorkspaceParams {
  user: User | null;
  authReady: boolean;
  activeTab: WorkspaceTab;
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  showToast: ShowToastFn;
}

export function useOrderBlocksWorkspace({
  user,
  authReady,
  activeTab,
  portfolioSymbols,
  watchlistSymbols,
  showToast,
}: UseOrderBlocksWorkspaceParams) {
  const [cloudObSetups, setCloudObSetups] = useState<SavedObSetupRecord[]>([]);
  const [cloudObJournal, setCloudObJournal] = useState<ObJournalEntryRecord[]>([]);
  const [guestObSetups, setGuestObSetups] = useState<SavedObSetupRecord[]>([]);
  const [guestObJournal, setGuestObJournal] = useState<ObJournalEntryRecord[]>([]);

  const [sharedObScan, setSharedObScan] = useState<ObScanResponse | null>(null);
  const [loadingSharedObScan, setLoadingSharedObScan] = useState(false);
  const [obFocusRequest, setObFocusRequest] = useState<{
    symbol: string;
    side?: 'BULLISH' | 'BEARISH' | 'ALL';
    subTab?: 'scanner' | 'chart' | 'setups' | 'journal';
    nonce: number;
  } | null>(null);
  const [obLearnFilterPreset, setObLearnFilterPreset] = useState<{
    filter: 'all' | 'in_zone' | 'near_zone' | 'trap' | 'bos';
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudObSetups([]);
      setCloudObJournal([]);
      return;
    }

    const unsubObSetups = subscribeObSetups(
      user.uid,
      (items) => setCloudObSetups(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync saved Order Block setups.', 'error');
      }
    );

    const unsubObJournal = subscribeObJournal(
      user.uid,
      (items) => setCloudObJournal(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync SMC trade journal.', 'error');
      }
    );

    return () => {
      unsubObSetups();
      unsubObJournal();
    };
  }, [authReady, user, showToast]);

  const activeObSetups = user ? cloudObSetups : guestObSetups;
  const activeObJournal = user ? cloudObJournal : guestObJournal;

  const fetchSharedObScan = useCallback(
    async (forceRefresh = false) => {
      if (
        !forceRefresh &&
        sharedObScan &&
        Date.now() - Date.parse(sharedObScan.computedAt) < 120_000
      ) {
        return;
      }
      setLoadingSharedObScan(true);
      try {
        const res = await apiFetch('/api/order-blocks/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeframe: '15m',
            portfolioSymbols,
            watchlistSymbols,
            forceRefresh,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as ObScanResponse;
        setSharedObScan(data);
      } catch {
        // non-blocking for Home overview
      } finally {
        setLoadingSharedObScan(false);
      }
    },
    [portfolioSymbols, watchlistSymbols, sharedObScan]
  );

  useEffect(() => {
    if (activeTab === 'overview' && !sharedObScan && !loadingSharedObScan) {
      void fetchSharedObScan(false);
    }
  }, [activeTab, sharedObScan, loadingSharedObScan, fetchSharedObScan]);

  const handleSaveObSetup = async (input: {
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
  }) => {
    if (user) {
      try {
        await createObSetup(user.uid, input);
        showToast(`Bookmarked ${input.ticker} (${input.timeframe}) setup to cloud watchbook.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to save setup.', 'error');
        throw err;
      }
    } else {
      const rec: SavedObSetupRecord = {
        id: `obs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: 'guest',
        ...input,
        notes: input.notes || '',
        status: 'WATCHING',
      };
      setGuestObSetups((prev) => [rec, ...prev]);
      showToast(`Bookmarked ${input.ticker} (${input.timeframe}) setup in session.`);
    }
  };

  const handleUpdateObSetup = async (
    setupId: string,
    patch: { status?: ObSetupStatus; notes?: string }
  ) => {
    if (user) {
      try {
        await updateObSetup(user.uid, setupId, patch);
        showToast('Setup status updated.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update setup.', 'error');
        throw err;
      }
    } else {
      setGuestObSetups((prev) => prev.map((s) => (s.id === setupId ? { ...s, ...patch } : s)));
      showToast('Setup status updated.');
    }
  };

  const handleDeleteObSetup = async (setupId: string) => {
    if (user) {
      try {
        await deleteObSetup(user.uid, setupId);
        showToast('Removed setup from cloud watchbook.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to delete setup.', 'error');
        throw err;
      }
    } else {
      setGuestObSetups((prev) => prev.filter((s) => s.id !== setupId));
      showToast('Removed setup from session.');
    }
  };

  const handleSaveObJournalEntry = async (input: {
    id?: string;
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
  }) => {
    if (user) {
      try {
        if (input.id) {
          await updateObJournalEntry(user.uid, input.id, {
            entryPrice: input.entryPrice,
            stopLoss: input.stopLoss,
            targetPrice: input.targetPrice,
            exitPrice: input.exitPrice,
            quantity: input.quantity,
            status: input.status,
            realizedPnl: input.realizedPnl,
            rMultiple: input.rMultiple,
            exitDate: input.exitDate,
            thesis: input.thesis,
            lesson: input.lesson,
          });
          showToast(`Updated ${input.ticker} SMC journal entry.`);
        } else {
          await createObJournalEntry(user.uid, input);
          showToast(`Logged ${input.ticker} trade to cloud SMC journal.`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to save journal entry.', 'error');
        throw err;
      }
    } else {
      if (input.id) {
        setGuestObJournal((prev) =>
          prev.map((j) =>
            j.id === input.id
              ? {
                  ...j,
                  entryPrice: input.entryPrice,
                  stopLoss: input.stopLoss,
                  targetPrice: input.targetPrice,
                  exitPrice: input.exitPrice,
                  quantity: input.quantity,
                  status: input.status,
                  realizedPnl: input.realizedPnl,
                  rMultiple: input.rMultiple,
                  exitDate: input.exitDate || '',
                  thesis: input.thesis || '',
                  lesson: input.lesson || '',
                }
              : j
          )
        );
        showToast(`Updated ${input.ticker} journal entry.`);
      } else {
        const rec: ObJournalEntryRecord = {
          id: `obj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: 'guest',
          symbol: input.symbol,
          ticker: input.ticker,
          companyName: input.companyName,
          direction: input.direction,
          timeframe: input.timeframe,
          setupType: input.setupType,
          entryPrice: input.entryPrice,
          stopLoss: input.stopLoss,
          targetPrice: input.targetPrice,
          exitPrice: input.exitPrice,
          quantity: input.quantity,
          status: input.status,
          realizedPnl: input.realizedPnl,
          rMultiple: input.rMultiple,
          entryDate: input.entryDate,
          exitDate: input.exitDate || '',
          thesis: input.thesis || '',
          lesson: input.lesson || '',
        };
        setGuestObJournal((prev) => [rec, ...prev]);
        showToast(`Logged ${input.ticker} trade to session journal.`);
      }
    }
  };

  const handleDeleteObJournalEntry = async (entryId: string) => {
    if (user) {
      try {
        await deleteObJournalEntry(user.uid, entryId);
        showToast('Journal entry deleted.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to delete entry.', 'error');
        throw err;
      }
    } else {
      setGuestObJournal((prev) => prev.filter((j) => j.id !== entryId));
      showToast('Journal entry removed.');
    }
  };

  return {
    activeObSetups,
    activeObJournal,
    sharedObScan,
    setSharedObScan,
    loadingSharedObScan,
    fetchSharedObScan,
    obFocusRequest,
    setObFocusRequest,
    obLearnFilterPreset,
    setObLearnFilterPreset,
    handleSaveObSetup,
    handleUpdateObSetup,
    handleDeleteObSetup,
    handleSaveObJournalEntry,
    handleDeleteObJournalEntry,
  };
}
