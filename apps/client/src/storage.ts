export {
  loadTrades, saveTrade, deleteTrade, mergeTrades, loadExecutions, saveExecution, deleteExecution,
  getPendingChanges, markChangesSynced,
  getLegacyTradeMappings, saveLegacyTradeMapping, mergeRemoteTrades, mergeRemoteExecutions, rebasePendingTrade, resolveRemoteTrade
} from "./storage.native";