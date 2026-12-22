import { describe, expect, it } from "vitest";
import { planBackupExecutionMerge } from "./backup-execution-merge";
import type { TradeExecution } from "./storage.types";

const execution: TradeExecution = {
  id: "exec-1", tradeId: "trade-1", action: "close",
  occurredAt: "2026-12-19T01:00:00.000Z", quantity: "0.05", price: "2655.25",
  feeAmount: "1.25", feeCurrency: "USD", feeToAccountRate: null, source: "manual"
};

describe("backup execution restore preflight", () => {
  it("adds new executions and skips identical IDs", () => {
    const result = planBackupExecutionMerge([execution], [
      execution, { ...execution, id: "exec-2", quantity: "0.02" }
    ], new Set(["trade-1"]));
    expect(result.additions.map(item => item.id)).toEqual(["exec-2"]);
    expect(result.identical).toBe(1);
  });

  it("rejects an existing ID whose execution data differs", () => {
    expect(() => planBackupExecutionMerge([execution], [
      { ...execution, price: "2656.00" }
    ], new Set(["trade-1"]))).toThrow("conflicts with different local execution data");
  });

  it("rejects duplicate IDs inside the incoming backup", () => {
    expect(() => planBackupExecutionMerge([], [execution, { ...execution }], new Set(["trade-1"])))
      .toThrow("duplicate execution IDs");
  });

  it("rejects an orphan execution before any writes", () => {
    expect(() => planBackupExecutionMerge([], [execution], new Set()))
      .toThrow("refers to a trade that is not available");
  });

  it("rejects a local store that already contains duplicate execution IDs", () => {
    expect(() => planBackupExecutionMerge([execution, { ...execution }], [], new Set(["trade-1"])))
      .toThrow("Local journal contains duplicate execution IDs");
  });

  it("compares every persisted execution field", () => {
    const changed: TradeExecution[] = [
      { ...execution, tradeId: "trade-2" },
      { ...execution, action: "adjustment" },
      { ...execution, occurredAt: "2026-12-19T02:00:00.000Z" },
      { ...execution, quantity: "0.06" },
      { ...execution, price: "2656" },
      { ...execution, feeAmount: "2" },
      { ...execution, feeCurrency: "EUR" },
      { ...execution, feeToAccountRate: "1.1" },
      { ...execution, source: "csv_import" }
    ];
    for (const item of changed) {
      expect(() => planBackupExecutionMerge([execution], [item], new Set(["trade-1", "trade-2"])))
        .toThrow("conflicts with different local execution data");
    }
  });
});
