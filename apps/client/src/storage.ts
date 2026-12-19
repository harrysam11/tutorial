export {
  loadTrades, saveTrade, deleteTrade, mergeTrades,
  getPendingChanges, markChangesSynced,
  getLegacyTradeMappings, saveLegacyTradeMapping
} from "./storage.native";