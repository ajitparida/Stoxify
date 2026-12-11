import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  batchCreateMutualFundHoldings,
  batchDeleteMutualFundHoldings,
  createMutualFundHolding,
  createSipBasket,
  deleteMutualFundHolding,
  deleteSipBasket,
  subscribeMutualFunds,
  subscribeSipBaskets,
  updateMutualFundHolding,
  updateSipBasket,
} from '../firebase';
import type {
  MfAiSwitchAdviceResponse,
  MfBasketRebalanceMode,
  MfBasketTemplateId,
  MfHoldingSource,
  MfMarketRegime,
  MfOptionType,
  MfPlanType,
  MutualFundAnalysisResponse,
  MutualFundHoldingRecord,
  SavedSipBasketRecord,
  SavedSipBasketSleeve,
} from '../types/market';
import { apiFetch, formatApiError, readApiError } from '../utils/apiClient';
import { SAMPLE_MF_HOLDINGS } from '../utils/portfolioAnalytics';

type ShowToastFn = (message: string, type?: 'success' | 'error') => void;

export function useMutualFundsWorkspace(
  user: User | null,
  authReady: boolean,
  showToast: ShowToastFn
) {
  const [cloudMutualFunds, setCloudMutualFunds] = useState<MutualFundHoldingRecord[]>([]);
  const [cloudSipBaskets, setCloudSipBaskets] = useState<SavedSipBasketRecord[]>([]);
  const [guestMutualFunds, setGuestMutualFunds] = useState<MutualFundHoldingRecord[]>([]);
  const [guestSipBaskets, setGuestSipBaskets] = useState<SavedSipBasketRecord[]>([]);

  const [mfAnalysis, setMfAnalysis] = useState<MutualFundAnalysisResponse | null>(null);
  const [loadingMfAnalysis, setLoadingMfAnalysis] = useState(false);
  const [mfAnalysisError, setMfAnalysisError] = useState<string | null>(null);
  const [mfTaxSlabPct, setMfTaxSlabPct] = useState(30);
  const [mfLtcgExemption, setMfLtcgExemption] = useState(125000);
  const [mfAiAdvice, setMfAiAdvice] = useState<MfAiSwitchAdviceResponse | null>(null);
  const [mfAiLoading, setMfAiLoading] = useState(false);
  const [mfAiError, setMfAiError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !user) {
      setCloudMutualFunds([]);
      setCloudSipBaskets([]);
      return;
    }

    const unsubMutualFunds = subscribeMutualFunds(
      user.uid,
      (items) => setCloudMutualFunds(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync cloud mutual funds.', 'error');
      }
    );

    const unsubSipBaskets = subscribeSipBaskets(
      user.uid,
      (items) => setCloudSipBaskets(items),
      (err) => {
        console.error(err);
        showToast('Unable to sync saved SIP baskets.', 'error');
      }
    );

    return () => {
      unsubMutualFunds();
      unsubSipBaskets();
    };
  }, [authReady, user, showToast]);

  const activeMutualFunds = user ? cloudMutualFunds : guestMutualFunds;
  const activeSipBaskets = user ? cloudSipBaskets : guestSipBaskets;

  const fetchMutualFundAnalysis = useCallback(async () => {
    if (activeMutualFunds.length === 0) {
      setMfAnalysis({
        funds: [],
        summary: {
          totalInvested: 0,
          totalCurrent: 0,
          totalGain: 0,
          totalGainPercent: 0,
          estXirr: null,
          totalAnnualFeeDrag: 0,
          regularCommissionLeak: 0,
          tenYearCommissionLeak: 0,
          switchCount: 0,
          regularPlanCount: 0,
          underperformerCount: 0,
        },
        analyzedAt: new Date().toISOString(),
      });
      setMfAnalysisError(null);
      return;
    }

    setLoadingMfAnalysis(true);
    setMfAnalysisError(null);
    try {
      const res = await fetch('/api/mf/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          holdings: activeMutualFunds,
          taxSlabPct: mfTaxSlabPct,
          ltcgExemptionRemaining: mfLtcgExemption,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'AMFI mutual fund analytics unavailable.');
      }
      const data = (await res.json()) as MutualFundAnalysisResponse;
      setMfAnalysis(data);
    } catch (err) {
      setMfAnalysisError(
        err instanceof Error ? err.message : 'Unable to analyze mutual funds against AMFI.'
      );
    } finally {
      setLoadingMfAnalysis(false);
    }
  }, [activeMutualFunds, mfTaxSlabPct, mfLtcgExemption]);

  useEffect(() => {
    void fetchMutualFundAnalysis();
  }, [fetchMutualFundAnalysis]);

  const handleSaveMutualFund = async (data: {
    id?: string;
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
    monthlySipAmount: number;
    folioNumber: string;
    source: MfHoldingSource;
  }) => {
    if (user) {
      if (data.id) {
        await updateMutualFundHolding(user.uid, data.id, {
          units: data.units,
          avgNav: data.avgNav,
          purchaseDate: data.purchaseDate,
          isSip: data.isSip,
          monthlySipAmount: data.monthlySipAmount,
          folioNumber: data.folioNumber,
        });
        showToast(`Updated ${data.schemeName.split(' - ')[0]} in cloud portfolio.`);
      } else {
        await createMutualFundHolding(user.uid, data);
        showToast(`Added ${data.schemeName.split(' - ')[0]} to cloud portfolio.`);
      }
    } else {
      if (data.id) {
        setGuestMutualFunds((prev) =>
          prev.map((m) => (m.id === data.id ? { ...m, ...data } : m))
        );
        showToast(`Updated ${data.schemeName.split(' - ')[0]} in session.`);
      } else {
        setGuestMutualFunds((prev) => [
          {
            ...data,
            id: `guest_mf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            userId: 'guest',
          },
          ...prev,
        ]);
        showToast(`Added ${data.schemeName.split(' - ')[0]} (sign in to sync permanently).`);
      }
    }
  };

  const handleDeleteMutualFund = async (id: string) => {
    if (user) {
      try {
        await deleteMutualFundHolding(user.uid, id);
        showToast('Mutual fund holding removed.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to delete mutual fund.', 'error');
      }
    } else {
      setGuestMutualFunds((prev) => prev.filter((m) => m.id !== id));
      showToast('Mutual fund removed from session.');
    }
  };

  const handleImportMutualFunds = async (
    rows: Array<{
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
      monthlySipAmount: number;
      folioNumber: string;
      source: MfHoldingSource;
    }>
  ) => {
    if (user) {
      await batchCreateMutualFundHoldings(user.uid, rows);
      showToast(`Imported ${rows.length} mutual funds to your cloud portfolio.`);
    } else {
      const mapped: MutualFundHoldingRecord[] = rows.map((r, i) => ({
        ...r,
        id: `mf_imp_${Date.now()}_${i}`,
        userId: 'guest',
      }));
      setGuestMutualFunds((prev) => [...mapped, ...prev]);
      showToast(`Loaded ${rows.length} mutual funds into active workspace.`);
    }
  };

  const handleSaveSipBasket = async (input: {
    id?: string;
    name: string;
    templateId: MfBasketTemplateId;
    investmentMode: 'SIP' | 'LUMPSUM';
    monthlyAmount: number;
    sipDay: number;
    rebalanceMode: MfBasketRebalanceMode;
    status?: 'ACTIVE' | 'PAUSED';
    sleeves: SavedSipBasketSleeve[];
    lastRebalancedRegime: MfMarketRegime;
    lastRebalancedDate: string;
  }) => {
    if (user) {
      try {
        if (input.id) {
          await updateSipBasket(user.uid, input.id, {
            name: input.name,
            investmentMode: input.investmentMode,
            monthlyAmount: input.monthlyAmount,
            sipDay: input.sipDay,
            rebalanceMode: input.rebalanceMode,
            status: input.status,
            sleeves: input.sleeves,
            lastRebalancedRegime: input.lastRebalancedRegime,
            lastRebalancedDate: input.lastRebalancedDate,
          });
          showToast(`Updated "${input.name}" in your cloud workspace.`);
        } else {
          await createSipBasket(user.uid, input);
          showToast(`Saved "${input.name}" SIP basket to your cloud workspace.`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to save SIP basket.', 'error');
        throw err;
      }
    } else {
      if (input.id) {
        setGuestSipBaskets((prev) =>
          prev.map((b) =>
            b.id === input.id
              ? {
                  ...b,
                  name: input.name,
                  investmentMode: input.investmentMode,
                  monthlyAmount: input.monthlyAmount,
                  sipDay: input.sipDay,
                  rebalanceMode: input.rebalanceMode,
                  status: input.status ?? b.status,
                  sleeves: input.sleeves,
                  lastRebalancedRegime: input.lastRebalancedRegime,
                  lastRebalancedDate: input.lastRebalancedDate,
                }
              : b
          )
        );
        showToast(`Updated "${input.name}" in active session.`);
      } else {
        const record: SavedSipBasketRecord = {
          id: `sip_${input.templateId}_${Date.now()}`,
          userId: 'guest',
          name: input.name,
          templateId: input.templateId,
          investmentMode: input.investmentMode,
          monthlyAmount: input.monthlyAmount,
          sipDay: input.sipDay,
          rebalanceMode: input.rebalanceMode,
          status: input.status ?? 'ACTIVE',
          sleeves: input.sleeves,
          lastRebalancedRegime: input.lastRebalancedRegime,
          lastRebalancedDate: input.lastRebalancedDate,
        };
        setGuestSipBaskets((prev) => [record, ...prev]);
        showToast(`Saved "${input.name}" SIP basket in active session.`);
      }
    }
  };

  const handleUpdateSipBasket = async (
    basketId: string,
    patch: {
      status?: 'ACTIVE' | 'PAUSED';
      sleeves?: SavedSipBasketSleeve[];
      lastRebalancedRegime?: MfMarketRegime;
      lastRebalancedDate?: string;
      monthlyAmount?: number;
      sipDay?: number;
    }
  ) => {
    if (user) {
      try {
        await updateSipBasket(user.uid, basketId, patch);
        showToast('SIP basket plan updated.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update SIP basket.', 'error');
        throw err;
      }
    } else {
      setGuestSipBaskets((prev) =>
        prev.map((b) => (b.id === basketId ? { ...b, ...patch } : b))
      );
      showToast('SIP basket plan updated.');
    }
  };

  const handleDeleteSipBasket = async (basketId: string) => {
    if (user) {
      try {
        await deleteSipBasket(user.uid, basketId);
        showToast('SIP basket deleted from cloud workspace.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to delete SIP basket.', 'error');
        throw err;
      }
    } else {
      setGuestSipBaskets((prev) => prev.filter((b) => b.id !== basketId));
      showToast('SIP basket removed from session.');
    }
  };

  const handleAddBasketToMutualFunds = async (
    items: Array<{
      schemeCode: string;
      schemeName: string;
      fundHouse: string;
      category: string;
      units: number;
      avgNav: number;
      purchaseDate: string;
      isSip: boolean;
      monthlySipAmount: number;
    }>
  ) => {
    if (items.length === 0) return;
    const rows = items.map((item) => ({
      schemeCode: item.schemeCode,
      schemeName: item.schemeName,
      fundHouse: item.fundHouse,
      category: item.category,
      planType: 'Direct' as MfPlanType,
      optionType: 'Growth' as MfOptionType,
      units: item.units,
      avgNav: item.avgNav,
      purchaseDate: item.purchaseDate,
      isSip: item.isSip,
      monthlySipAmount: item.monthlySipAmount,
      folioNumber: '',
      source: 'manual' as MfHoldingSource,
    }));

    if (user) {
      try {
        await batchCreateMutualFundHoldings(user.uid, rows);
        showToast(`Added ${rows.length} basket funds to Mutual Funds Pro at live AMFI NAVs.`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to add basket funds to Mutual Funds Pro.',
          'error'
        );
        throw err;
      }
    } else {
      const mapped: MutualFundHoldingRecord[] = rows.map((r, i) => ({
        ...r,
        id: `mf_basket_${Date.now()}_${i}`,
        userId: 'guest',
      }));
      setGuestMutualFunds((prev) => [...mapped, ...prev]);
      showToast(`Added ${rows.length} basket funds to Mutual Funds Pro.`);
    }
  };

  const handleGenerateMfAiAdvice = async () => {
    if (!mfAnalysis || mfAnalysis.funds.length === 0) return;
    setMfAiLoading(true);
    setMfAiError(null);
    try {
      const res = await apiFetch('/api/mf/ai-switch-advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          funds: mfAnalysis.funds,
          summary: mfAnalysis.summary,
        }),
      });
      if (!res.ok) {
        const errMsg = await readApiError(res, 'AI mutual fund switch strategy failed.');
        throw new Error(formatApiError(errMsg, 'AI mutual fund switch strategy failed.'));
      }
      const data = (await res.json()) as MfAiSwitchAdviceResponse;
      setMfAiAdvice(data);
      showToast(
        data.analysisSource === 'fallback_engine'
          ? 'Switch execution plan generated via AMFI Quant Engine (Gemini free-tier quota reached).'
          : 'AI mutual fund switch strategy ready.'
      );
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Failed to generate switch strategy.';
      const msg = formatApiError(rawMsg, 'Failed to generate switch strategy.');
      setMfAiError(msg);
      showToast(msg, 'error');
    } finally {
      setMfAiLoading(false);
    }
  };

  const seedDemoMutualFunds = async () => {
    if (user) {
      await batchCreateMutualFundHoldings(
        user.uid,
        SAMPLE_MF_HOLDINGS.map((m) => ({
          schemeCode: m.schemeCode,
          schemeName: m.schemeName,
          fundHouse: m.fundHouse,
          category: m.category,
          planType: m.planType,
          optionType: m.optionType,
          units: m.units,
          avgNav: m.avgNav,
          purchaseDate: m.purchaseDate,
          isSip: m.isSip,
          monthlySipAmount: m.monthlySipAmount,
          folioNumber: m.folioNumber,
          source: m.source,
        }))
      );
    } else {
      setGuestMutualFunds(SAMPLE_MF_HOLDINGS);
    }
  };

  const clearAllMutualFunds = async () => {
    if (user) {
      await batchDeleteMutualFundHoldings(
        user.uid,
        cloudMutualFunds.map((m) => m.id)
      );
    } else {
      setGuestMutualFunds([]);
    }
    setMfAiAdvice(null);
  };

  return {
    activeMutualFunds,
    activeSipBaskets,
    mfAnalysis,
    loadingMfAnalysis,
    mfAnalysisError,
    mfTaxSlabPct,
    setMfTaxSlabPct,
    mfLtcgExemption,
    setMfLtcgExemption,
    mfAiAdvice,
    mfAiLoading,
    mfAiError,
    fetchMutualFundAnalysis,
    handleSaveMutualFund,
    handleDeleteMutualFund,
    handleImportMutualFunds,
    handleSaveSipBasket,
    handleUpdateSipBasket,
    handleDeleteSipBasket,
    handleAddBasketToMutualFunds,
    handleGenerateMfAiAdvice,
    seedDemoMutualFunds,
    clearAllMutualFunds,
  };
}
