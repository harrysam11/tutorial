export type PropFirmRuleInput = {
  initialBalance: string;
  dailyStartBalance: string;
  currentEquity: string;
  maxDailyLossPercent: string;
  maxOverallLossPercent: string;
  profitTargetPercent: string;
};

export type PropFirmRuleResult = {
  dailyLossAmount: string;
  dailyLossLimit: string;
  dailyLossRemaining: string;
  overallDrawdownAmount: string;
  overallLossLimit: string;
  overallLossRemaining: string;
  profitTargetAmount: string;
  profitTargetRemaining: string;
  dailyLimitReached: boolean;
  overallLimitReached: boolean;
  targetReached: boolean;
};

function positive(value: string, label: string): number {
  if (!/^(?:0|[1-9]\\d*)(?:\\.\\d+)?$/.test(value.trim())) {
    throw new Error(label + " must be a non-negative decimal number.");
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(label + " is outside the supported range.");
  return parsed;
}

function fixed(value: number): string {
  return value.toFixed(2);
}

/** Manual, balance-based rule estimate. Firms may use equity, trailing, or intraday rules. */
export function calculatePropFirmRules(input: PropFirmRuleInput): PropFirmRuleResult {
  const initial = positive(input.initialBalance, "Initial balance");
  const dailyStart = positive(input.dailyStartBalance, "Daily starting balance");
  const equity = positive(input.currentEquity, "Current equity");
  const dailyPct = positive(input.maxDailyLossPercent, "Maximum daily loss");
  const overallPct = positive(input.maxOverallLossPercent, "Maximum overall loss");
  const targetPct = positive(input.profitTargetPercent, "Profit target");
  if (initial <= 0 || dailyStart <= 0) throw new Error("Initial and daily starting balances must be greater than zero.");
  if (dailyPct > 100 || overallPct > 1000 || targetPct > 1000) throw new Error("Check the percentage inputs; one is outside the supported range.");
  const dailyLimit = dailyStart * dailyPct / 100;
  const overallLimit = initial * overallPct / 100;
  const target = initial * targetPct / 100;
  const dailyLoss = Math.max(0, dailyStart - equity);
  const overallDrawdown = Math.max(0, initial - equity);
  const targetRemaining = Math.max(0, initial + target - equity);
  return {
    dailyLossAmount: fixed(dailyLoss),
    dailyLossLimit: fixed(dailyLimit),
    dailyLossRemaining: fixed(Math.max(0, dailyLimit - dailyLoss)),
    overallDrawdownAmount: fixed(overallDrawdown),
    overallLossLimit: fixed(overallLimit),
    overallLossRemaining: fixed(Math.max(0, overallLimit - overallDrawdown)),
    profitTargetAmount: fixed(target),
    profitTargetRemaining: fixed(targetRemaining),
    dailyLimitReached: dailyLoss >= dailyLimit,
    overallLimitReached: overallDrawdown >= overallLimit,
    targetReached: equity >= initial + target
  };
}
