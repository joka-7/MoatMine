import { describe, expect, it } from "vitest";
import type { StrategyRules } from "../api";
import { badField, goalsOf, MAX_SYMBOLS, toDraft, toRules, withSymbols, type NumberField } from "./form";

const RULES: StrategyRules = {
  symbols: ["AAPL"], goal_annual_pct: 12, max_loss_pct: 15, amount: 10_000, hold_days: 365, intent: "growth",
  take_profit_pct: 24, stop_loss_pct: null, max_hold_days: 365, max_position_pct: 10, max_volatility_pct: 40,
  above_sma200: true, min_momentum_pct: 0, rank_by: "momentum", review_days: 21, fee_pct: 0.1,
};
const typed = (field: NumberField, value: string) => {
  const draft = toDraft(RULES);
  return { ...draft, numbers: { ...draft.numbers, [field]: value } };
};

describe("toRules", () => {
  it("gives back what was put in the form, with a blank rule switched off", () => {
    expect(toRules(toDraft(RULES))).toEqual(RULES);
  });

  it.each<[NumberField, string]>([["amount", ""], ["max_position_pct", "0"], ["stop_loss_pct", "-5"], ["hold_days", "1.5"], ["fee_pct", "9"]])("refuses %s = %j and says which field", (field, value) => {
    expect(toRules(typed(field, value))).toBeNull();
    expect(badField(typed(field, value))).toBe(field);
  });

  it("needs at least one stock", () => {
    expect(toRules({ ...toDraft(RULES), symbols: [] })).toBeNull();
  });
});

describe("goalsOf", () => {
  it("waits until every goal is filled in", () => {
    expect(goalsOf(typed("max_loss_pct", ""))).toBeNull();
    expect(goalsOf(typed("fee_pct", ""))).toMatchObject({ goal_annual_pct: 12, intent: "growth" });
  });
});

describe("withSymbols", () => {
  it("adds each stock once and stops at the limit", () => {
    expect(withSymbols(["AAPL"], ["aapl", "msft"])).toEqual(["AAPL", "MSFT"]);
    expect(withSymbols([], Array.from({ length: 40 }, (_, i) => `S${i}`))).toHaveLength(MAX_SYMBOLS);
  });
});
