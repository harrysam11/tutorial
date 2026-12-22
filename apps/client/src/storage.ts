export {
  loadTrades, saveTrade, deleteTrade, mergeTrades, loadExecutions, saveExecution, deleteExecution,
  loadInstrumentSpecs, saveInstrumentSpec, restoreBackupData,
  getPendingChanges, markChangesSynced,
  getLegacyTradeMappings, saveLegacyTradeMapping, mergeRemoteTrades, mergeRemoteExecutions, rebasePendingTrade, resolveRemoteTrade
} from "./storage.native";