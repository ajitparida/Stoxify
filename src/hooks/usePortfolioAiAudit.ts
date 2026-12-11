import { useCallback, useState } from 'react';
import type {
  CapitalRotationResponse,
  EnrichedHolding,
  HoldingRecord,
  PortfolioAnalysisResponse,
} from '../types/market';
import { apiFetch, formatApiError, readApiError } from '../utils/apiClient';

type ShowToastFn = (message: string, type?: 'success' | 'error') => void;

interface UsePortfolioAiAuditParams {
  activeHoldings: HoldingRecord[];
  enrichedHoldings: EnrichedHolding[];
  totalPortfolioValue: number;
  showToast: ShowToastFn;
}

export function usePortfolioAiAudit({
  activeHoldings,
  enrichedHoldings,
  totalPortfolioValue,
  showToast,
}: UsePortfolioAiAuditParams) {
  const [aiAnalysis, setAiAnalysis] = useState<PortfolioAnalysisResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiBatchProgress, setAiBatchProgress] = useState<{
    currentBatch: number;
    totalBatches: number;
    evaluatedCount: number;
    totalCount: number;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [rotationData, setRotationData] = useState<CapitalRotationResponse | null>(null);
  const [rotationLoading, setRotationLoading] = useState(false);
  const [rotationError, setRotationError] = useState<string | null>(null);

  const getConsolidatedHoldings = useCallback(() => {
    const valueBySymbol = new Map<string, number>();
    for (const eh of enrichedHoldings) {
      const sym = eh.symbol.toUpperCase();
      valueBySymbol.set(sym, (valueBySymbol.get(sym) ?? 0) + eh.currentValue);
    }

    const consolidatedMap = new Map<
      string,
      {
        symbol: string;
        companyName: string;
        exchange: string;
        sector: string;
        quantity: number;
        avgBuyPrice: number;
        buyDate: string;
      }
    >();

    for (const h of activeHoldings) {
      const sym = h.symbol.toUpperCase();
      const existing = consolidatedMap.get(sym);
      if (!existing) {
        consolidatedMap.set(sym, {
          symbol: sym,
          companyName: h.companyName,
          exchange: h.exchange,
          sector: h.sector,
          quantity: h.quantity,
          avgBuyPrice: h.avgBuyPrice,
          buyDate: h.buyDate,
        });
      } else {
        const totalQty = existing.quantity + h.quantity;
        const totalCost = existing.quantity * existing.avgBuyPrice + h.quantity * h.avgBuyPrice;
        consolidatedMap.set(sym, {
          ...existing,
          quantity: Number(totalQty.toFixed(4)),
          avgBuyPrice: totalQty > 0 ? Number((totalCost / totalQty).toFixed(2)) : existing.avgBuyPrice,
          buyDate: existing.buyDate <= h.buyDate ? existing.buyDate : h.buyDate,
        });
      }
    }

    return {
      valueBySymbol,
      uniqueSortedHoldings: Array.from(consolidatedMap.values()).sort(
        (a, b) => (valueBySymbol.get(b.symbol) ?? 0) - (valueBySymbol.get(a.symbol) ?? 0)
      ),
    };
  }, [activeHoldings, enrichedHoldings]);

  const handleRunCapitalRotation = useCallback(async () => {
    if (activeHoldings.length === 0) return;
    setRotationLoading(true);
    setRotationError(null);
    const { uniqueSortedHoldings } = getConsolidatedHoldings();

    try {
      const res = await apiFetch('/api/portfolio/rotation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holdings: uniqueSortedHoldings }),
      });
      if (!res.ok) {
        const errMsg = await readApiError(res, 'Failed to compute Smart Capital Rotation.');
        throw new Error(formatApiError(errMsg, 'Failed to compute Smart Capital Rotation.'));
      }
      const json = (await res.json()) as CapitalRotationResponse;
      setRotationData(json);
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : 'Unable to scan Smart Capital Rotation setups.';
      setRotationError(formatApiError(rawMsg, 'Unable to scan Smart Capital Rotation setups.'));
    } finally {
      setRotationLoading(false);
    }
  }, [activeHoldings.length, getConsolidatedHoldings]);

  const handleRunAiAnalysis = async () => {
    if (activeHoldings.length === 0) return;
    setAiLoading(true);
    setAiError(null);
    void handleRunCapitalRotation();

    const { valueBySymbol, uniqueSortedHoldings } = getConsolidatedHoldings();

    const CLIENT_AI_BATCH_SIZE = 40;
    const batches: Array<typeof uniqueSortedHoldings> = [];
    for (let i = 0; i < uniqueSortedHoldings.length; i += CLIENT_AI_BATCH_SIZE) {
      batches.push(uniqueSortedHoldings.slice(i, i + CLIENT_AI_BATCH_SIZE));
    }

    const totalCount = uniqueSortedHoldings.length;
    setAiBatchProgress({
      currentBatch: 1,
      totalBatches: batches.length,
      evaluatedCount: 0,
      totalCount,
    });

    try {
      let accumulated: PortfolioAnalysisResponse | null = null;
      let evaluatedCount = 0;

      for (let i = 0; i < batches.length; i++) {
        setAiBatchProgress({
          currentBatch: i + 1,
          totalBatches: batches.length,
          evaluatedCount,
          totalCount,
        });

        const res = await apiFetch('/api/portfolio/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            holdings: batches[i],
            totalPortfolioValue,
            skipPortfolioSummary: i > 0,
          }),
        });

        if (!res.ok) {
          const errMsg = await readApiError(
            res,
            `AI portfolio evaluation failed on batch ${i + 1} of ${batches.length}.`
          );
          throw new Error(
            formatApiError(
              errMsg,
              `AI portfolio evaluation failed on batch ${i + 1} of ${batches.length}.`
            )
          );
        }

        const batchData = (await res.json()) as PortfolioAnalysisResponse;
        evaluatedCount += batches[i].length;

        if (!accumulated) {
          accumulated = batchData;
        } else {
          const prevAcc: PortfolioAnalysisResponse = accumulated;
          const seenSyms = new Set(prevAcc.ratings.map((r) => r.symbol.toUpperCase()));
          const mergedRatings: PortfolioAnalysisResponse['ratings'] = [
            ...prevAcc.ratings,
            ...batchData.ratings.filter((r) => !seenSyms.has(r.symbol.toUpperCase())),
          ];

          const qtyMap = new Map(
            uniqueSortedHoldings.map((h) => [h.symbol.toUpperCase(), h.quantity])
          );
          let aggBase = 0;
          let agg1m = 0;
          let agg3m = 0;
          let agg6m = 0;
          let agg1y = 0;
          let agg5y = 0;
          let agg10y = 0;
          for (const rt of mergedRatings) {
            const symKey = rt.symbol.toUpperCase();
            const posVal = valueBySymbol.get(symKey) ?? 0;
            const qty = qtyMap.get(symKey) ?? 0;
            if (!rt.projection || posVal <= 0 || qty <= 0) continue;
            aggBase += posVal;
            agg1m +=
              typeof rt.projection.value1M === 'number' ? qty * rt.projection.value1M : posVal;
            agg3m +=
              typeof rt.projection.value3M === 'number' ? qty * rt.projection.value3M : posVal;
            agg6m += qty * rt.projection.value6M;
            agg1y += qty * rt.projection.value1Y;
            agg5y += qty * rt.projection.value5Y;
            agg10y += qty * rt.projection.value10Y;
          }

          accumulated = {
            ...prevAcc,
            ratings: mergedRatings,
            portfolioProjection:
              aggBase > 0
                ? {
                    return1MPercent: Number((((agg1m - aggBase) / aggBase) * 100).toFixed(1)),
                    value1M: Math.round(agg1m),
                    return3MPercent: Number((((agg3m - aggBase) / aggBase) * 100).toFixed(1)),
                    value3M: Math.round(agg3m),
                    return6MPercent: Number((((agg6m - aggBase) / aggBase) * 100).toFixed(1)),
                    value6M: Math.round(agg6m),
                    return1YPercent: Number((((agg1y - aggBase) / aggBase) * 100).toFixed(1)),
                    value1Y: Math.round(agg1y),
                    cagr5YPercent: Number(((Math.pow(agg5y / aggBase, 1 / 5) - 1) * 100).toFixed(1)),
                    value5Y: Math.round(agg5y),
                    cagr10YPercent: Number(
                      ((Math.pow(agg10y / aggBase, 1 / 10) - 1) * 100).toFixed(1)
                    ),
                    value10Y: Math.round(agg10y),
                    basisNote: prevAcc.portfolioProjection?.basisNote,
                  }
                : prevAcc.portfolioProjection,
            analyzedAt: batchData.analyzedAt,
            analysisSource:
              batchData.analysisSource === 'fallback_engine' ||
              prevAcc.analysisSource === 'fallback_engine'
                ? 'fallback_engine'
                : prevAcc.analysisSource,
            quotaNotice: batchData.quotaNotice || prevAcc.quotaNotice,
          };
        }

        setAiAnalysis(accumulated);
        setAiBatchProgress({
          currentBatch: i + 1,
          totalBatches: batches.length,
          evaluatedCount,
          totalCount,
        });
      }

      if (accumulated) {
        showToast(
          accumulated.analysisSource === 'fallback_engine'
            ? `Quantitative engine evaluated ${accumulated.ratings.length} holdings (Gemini free-tier quota reached).`
            : `AI evaluation completed for ${accumulated.ratings.length} unique holdings across ${batches.length} ${batches.length === 1 ? 'batch' : 'batches'}.`
        );
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unable to evaluate portfolio.';
      const msg = formatApiError(rawMsg, 'Unable to evaluate portfolio.');
      setAiError(msg);
      showToast(msg, 'error');
    } finally {
      setAiLoading(false);
      setAiBatchProgress(null);
    }
  };

  const resetAiResults = useCallback(() => {
    setAiAnalysis(null);
    setRotationData(null);
    setRotationError(null);
  }, []);

  return {
    aiAnalysis,
    setAiAnalysis,
    aiLoading,
    aiBatchProgress,
    aiError,
    rotationData,
    rotationLoading,
    rotationError,
    handleRunAiAnalysis,
    handleRunCapitalRotation,
    resetAiResults,
  };
}
