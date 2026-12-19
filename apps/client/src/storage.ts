export {
  loadTrades, saveTrade, deleteTrade, mergeTrades,
  getPendingChanges, markChangesSynced,
  getLegacyTradeMappings, saveLegacyTradeMapping, mergeRemoteTrades
} from "./storage.native";