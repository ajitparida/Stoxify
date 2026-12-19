import { lazy, Suspense } from 'react';
import { ShieldAlert } from 'lucide-react';
import { ConfirmActionModal } from '../ConfirmActionModal';
import type { LearnChapterId } from '../../utils/beginnerIntelligence';
import type {
  Exchange,
  HoldingRecord,
  HoldingSource,
  MfHoldingSource,
  MfOptionType,
  MfPlanType,
  MutualFundHoldingRecord,
} from '../../types/market';

const AddHoldingModal = lazy(() =>
  import('../AddHoldingModal').then((m) => ({ default: m.AddHoldingModal }))
);
const AddMutualFundModal = lazy(() =>
  import('../AddMutualFundModal').then((m) => ({ default: m.AddMutualFundModal }))
);
const MfImportModal = lazy(() =>
  import('../MfImportModal').then((m) => ({ default: m.MfImportModal }))
);
const ScreenshotImportModal = lazy(() =>
  import('../ScreenshotImportModal').then((m) => ({ default: m.ScreenshotImportModal }))
);
const VisualLearnGuideDrawer = lazy(() =>
  import('../VisualLearnGuideDrawer').then((m) => ({
    default: m.VisualLearnGuideDrawer,
  }))
);

export interface HoldingPrefill {
  symbol?: string;
  companyName?: string;
  exchange?: Exchange;
  sector?: string;
  avgBuyPrice?: number;
  quantity?: number;
  notes?: string;
  source?: HoldingSource;
}

interface AppModalsShellProps {
  isSignedIn: boolean;
  holdingsCount: number;
  mutualFundsCount: number;
  portfolioActionBusy: boolean;

  addModalOpen: boolean;
  editingHolding: HoldingRecord | null;
  prefillHolding: HoldingPrefill | null;
  onCloseAddHolding: () => void;
  onSaveHolding: (data: {
    id?: string;
    symbol: string;
    companyName: string;
    exchange: Exchange;
    sector: string;
    quantity: number;
    avgBuyPrice: number;
    buyDate: string;
    notes: string;
    source: HoldingSource;
  }) => Promise<void>;

  screenshotModalOpen: boolean;
  onCloseScreenshotModal: () => void;
  onImportScreenshotHoldings: (
    rows: Array<{
      symbol: string;
      companyName: string;
      exchange: Exchange;
      sector: string;
      quantity: number;
      avgBuyPrice: number;
      buyDate: string;
      notes: string;
    }>,
    options?: { replaceExisting?: boolean }
  ) => Promise<void>;

  addMfModalOpen: boolean;
  editingMfHolding: MutualFundHoldingRecord | null;
  onCloseAddMfModal: () => void;
  onSaveMutualFund: (data: {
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
  }) => Promise<void>;

  mfImportModalOpen: boolean;
  onCloseMfImportModal: () => void;
  onImportMutualFunds: (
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
      monthlySipAmount: number;
      folioNumber: string;
      source: MfHoldingSource;
    }>
  ) => Promise<void>;

  clearConfirmTarget: 'equities' | 'mutualFunds' | null;
  onCancelClear: () => void;
  onConfirmClear: () => void;

  onLearnGuideLiveExample: (chapter: LearnChapterId) => void;
  toast: { message: string; type: 'success' | 'error' } | null;
}

export function AppModalsShell({
  isSignedIn,
  holdingsCount,
  mutualFundsCount,
  portfolioActionBusy,
  addModalOpen,
  editingHolding,
  prefillHolding,
  onCloseAddHolding,
  onSaveHolding,
  screenshotModalOpen,
  onCloseScreenshotModal,
  onImportScreenshotHoldings,
  addMfModalOpen,
  editingMfHolding,
  onCloseAddMfModal,
  onSaveMutualFund,
  mfImportModalOpen,
  onCloseMfImportModal,
  onImportMutualFunds,
  clearConfirmTarget,
  onCancelClear,
  onConfirmClear,
  onLearnGuideLiveExample,
  toast,
}: AppModalsShellProps) {
  return (
    <>
      {addModalOpen && (
        <Suspense fallback={null}>
          <AddHoldingModal
            open={addModalOpen}
            onClose={onCloseAddHolding}
            editingHolding={editingHolding}
            prefill={prefillHolding}
            onSave={onSaveHolding}
          />
        </Suspense>
      )}

      {screenshotModalOpen && (
        <Suspense fallback={null}>
          <ScreenshotImportModal
            open={screenshotModalOpen}
            existingCount={holdingsCount}
            onClose={onCloseScreenshotModal}
            onImportConfirmed={onImportScreenshotHoldings}
          />
        </Suspense>
      )}

      {addMfModalOpen && (
        <Suspense fallback={null}>
          <AddMutualFundModal
            open={addMfModalOpen}
            onClose={onCloseAddMfModal}
            editingHolding={editingMfHolding}
            onSave={onSaveMutualFund}
          />
        </Suspense>
      )}

      {mfImportModalOpen && (
        <Suspense fallback={null}>
          <MfImportModal
            open={mfImportModalOpen}
            onClose={onCloseMfImportModal}
            onImportConfirmed={onImportMutualFunds}
          />
        </Suspense>
      )}

      <ConfirmActionModal
        open={clearConfirmTarget !== null}
        title={
          clearConfirmTarget === 'equities'
            ? 'Clear All Equity Holdings?'
            : 'Clear All Mutual Fund Holdings?'
        }
        description={
          clearConfirmTarget === 'equities'
            ? `This will permanently delete all ${holdingsCount} stock ${
                holdingsCount === 1 ? 'position' : 'positions'
              } from your ${isSignedIn ? 'cloud portfolio' : 'current session'}. You can re-import screenshots or pre-load demo stocks anytime.`
            : `This will permanently delete all ${mutualFundsCount} mutual fund ${
                mutualFundsCount === 1 ? 'scheme' : 'schemes'
              } from your ${isSignedIn ? 'cloud portfolio' : 'current session'}. You can re-import a CAS PDF / screenshot or pre-load demo funds anytime.`
        }
        confirmLabel={
          clearConfirmTarget === 'equities' ? 'Delete All Stocks' : 'Delete All Mutual Funds'
        }
        busy={portfolioActionBusy}
        onCancel={onCancelClear}
        onConfirm={onConfirmClear}
      />

      <Suspense fallback={null}>
        <VisualLearnGuideDrawer onShowLiveExample={onLearnGuideLiveExample} />
      </Suspense>

      {toast && (
        <div
          className={`fixed bottom-20 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 px-4 py-3 rounded-lg border shadow-lg text-xs font-medium flex items-center gap-2 ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          {toast.type === 'error' && <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />}
          <span>{toast.message}</span>
        </div>
      )}
    </>
  );
}
