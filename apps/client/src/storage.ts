export {
  loadTrades, saveTrade, deleteTrade, mergeTrades, loadExecutions, saveExecution, deleteExecution,
  getPendingChanges, markChangesSynced,
  getLegacyTradeMappings, saveLegacyTradeMapping, mergeRemoteTrades, rebasePendingTrade, resolveRemoteTrade
} from "./storage.native";