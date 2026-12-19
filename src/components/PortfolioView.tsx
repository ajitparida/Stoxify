import { useState } from 'react';
import type { EnrichedHolding, HoldingAiRating, HoldingRecord } from '../types/market';
import type { PortfolioDiagnosticsSummary } from '../utils/portfolioAnalytics';
import { PortfolioKpiHeader } from './portfolio/PortfolioKpiHeader';
import { PortfolioHoldingsTable } from './portfolio/PortfolioHoldingsTable';
import { PortfolioDividendsTab } from './portfolio/PortfolioDividendsTab';

interface PortfolioViewProps {
  holdings: EnrichedHolding[];
  diagnostics: PortfolioDiagnosticsSummary;
  loadingQuotes: boolean;
  isGuestMode: boolean;
  aiRatings?: HoldingAiRating[];
  busyAction?: boolean;
  onAddHolding: () => void;
  onUploadScreenshot: () => void;
  onEditHolding: (holding: HoldingRecord) => void;
  onDeleteHolding: (holdingId: string) => void;
  onInspectChart: (symbol: string, avgBuyPrice?: number) => void;
  onOpenDiagnostics: () => void;
  onRunAiAudit: () => void;
  onPreloadDemo: () => void;
  onClearAll: () => void;
  onRefreshQuotes?: () => void;
}

export function PortfolioView({
  holdings,
  diagnostics,
  loadingQuotes,
  isGuestMode,
  aiRatings = [],
  busyAction = false,
  onAddHolding,
  onUploadScreenshot,
  onEditHolding,
  onDeleteHolding,
  onInspectChart,
  onOpenDiagnostics,
  onRunAiAudit,
  onPreloadDemo,
  onClearAll,
  onRefreshQuotes,
}: PortfolioViewProps) {
  const [subTab, setSubTab] = useState<'holdings' | 'dividends'>('holdings');

  return (
    <div className="space-y-6">
      <PortfolioKpiHeader
        holdings={holdings}
        diagnostics={diagnostics}
        loadingQuotes={loadingQuotes}
        isGuestMode={isGuestMode}
        subTab={subTab}
        onChangeSubTab={setSubTab}
        onUploadScreenshot={onUploadScreenshot}
        onOpenDiagnostics={onOpenDiagnostics}
        onRefreshQuotes={onRefreshQuotes}
      />

      {(subTab === 'holdings' || holdings.length === 0) && (
        <PortfolioHoldingsTable
          holdings={holdings}
          loadingQuotes={loadingQuotes}
          aiRatings={aiRatings}
          busyAction={busyAction}
          onAddHolding={onAddHolding}
          onUploadScreenshot={onUploadScreenshot}
          onEditHolding={onEditHolding}
          onDeleteHolding={onDeleteHolding}
          onInspectChart={onInspectChart}
          onRunAiAudit={onRunAiAudit}
          onPreloadDemo={onPreloadDemo}
          onClearAll={onClearAll}
        />
      )}

      {holdings.length > 0 && subTab === 'dividends' && (
        <PortfolioDividendsTab
          totalHoldingsCount={holdings.length}
          diagnostics={diagnostics}
          onInspectChart={onInspectChart}
        />
      )}
    </div>
  );
}
