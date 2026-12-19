export {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  type FirestoreErrorInfo,
} from './firebaseRepos/core';

export {
  batchCreateHoldings,
  batchDeleteHoldings,
  batchReorderWatchlistItems,
  batchUpsertWatchlistItems,
  createHolding,
  deleteHolding,
  removeWatchlistItem,
  subscribeHoldings,
  subscribeWatchlist,
  updateHolding,
  updateWatchlistItem,
  upsertWatchlistItem,
} from './firebaseRepos/equities';

export {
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
} from './firebaseRepos/mutualFunds';

export {
  batchCreateAlgoOrders,
  batchDeleteAlgoOrders,
  createAlgoStrategy,
  deleteAlgoStrategy,
  subscribeAlgoOrders,
  subscribeAlgoStrategies,
  updateAlgoStrategy,
  updateAlgoStrategyStatus,
} from './firebaseRepos/algo';

export {
  deleteBacktestRun,
  saveBacktestRun,
  subscribeBacktestRuns,
} from './firebaseRepos/backtests';

export {
  createObJournalEntry,
  createObSetup,
  deleteObJournalEntry,
  deleteObSetup,
  subscribeObJournal,
  subscribeObSetups,
  updateObJournalEntry,
  updateObSetup,
} from './firebaseRepos/orderBlocks';

export {
  deleteSavedCorporateAlert,
  saveCorporateAlertPrefs,
  subscribeCorporateAlertPrefs,
  subscribeSavedCorporateAlerts,
  upsertSavedCorporateAlert,
} from './firebaseRepos/alerts';
