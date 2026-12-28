import { describe, expect, it } from "vitest";
import { placesFor, suggestRules, type Goals } from "./suggest";

const goals = (changes: Partial<Goals> = {}): Goals => ({ goal_annual_pct: 12, max_loss_pct: 15, amount: 10_000, hold_days: 365, intent: "growth", ...changes });
const LOOSE = { max_position_pct: 100, max_volatility_pct: 300 };

describe("suggestRules", () => {
  it("turns the four goals into rules", () => {
    expect(suggestRules(goals(), LOOSE)).toEqual({
      take_profit_pct: 24, stop_loss_pct: 15, max_hold_days: 365, max_position_pct: 10, max_volatility_pct: 40,
      above_sma200: true, min_momentum_pct: 0, rank_by: "momentum", review_days: 21, fee_pct: 0.1,
    });
  });

  it("scales the selling price with the holding period, within bounds", () => {
    expect(suggestRules(goals({ hold_days: 730 }), LOOSE).take_profit_pct).toBe(48);
    expect(suggestRules(goals({ hold_days: 7 }), LOOSE)).toMatchObject({ take_profit_pct: 5, review_days: 5 });
    expect(suggestRules(goals({ hold_days: 3650, goal_annual_pct: 100 }), LOOSE).take_profit_pct).toBe(300);
  });

  it("never goes past the limits of the user's risk profile", () => {
    expect(suggestRules(goals({ intent: "speculation" }), { max_position_pct: 8, max_volatility_pct: 35 }))
      .toMatchObject({ max_position_pct: 8, max_volatility_pct: 35 });
  });

  it("prefers calm stocks for income, hedging and retirement", () => {
    for (const intent of ["income", "hedge", "retirement"] as const) expect(suggestRules(goals({ intent }), LOOSE).rank_by).toBe("low_volatility");
  });
});

describe("placesFor", () => {
  it.each([[100, 1], [40, 2], [10, 10], [8.3, 12]])("at %s%% each there is room for %s", (max, places) => expect(placesFor(max)).toBe(places));
});
