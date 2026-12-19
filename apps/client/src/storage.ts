export {
  loadTrades, saveTrade, deleteTrade, mergeTrades,
  getPendingChanges, markChangesSynced,
  getLegacyTradeMappings, saveLegacyTradeMapping, mergeRemoteTrades, rebasePendingTrade, resolveRemoteTrade
} from "./storage.native";