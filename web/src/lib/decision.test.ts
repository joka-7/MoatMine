import { describe, expect, it } from "vitest";
import type { Analysts, Portfolio, Ratios, RiskProfile, SafetyReport, Valuation } from "./api";
import { averageCost, decisionPoints, type DecisionInputs } from "./decision";

const NOTHING: DecisionInputs = { symbol: "AAPL", safety: null, profile: null, valuation: null, analysts: null, ratios: null, price: null, portfolio: null };
const profile = { min_safety_score: 60, max_position_pct: 10 } as RiskProfile;
const safety = (score: number, severities: string[] = []) => ({ score, flags: severities.map((severity) => ({ code: "x", severity, message: "" })) }) as unknown as SafetyReport;
const valuation = (upside_pct: number) => ({ summary: { fair_value: 100, upside_pct } }) as Valuation;
const analysts = (buy: number, sell: number) => ({ recommendations: [{ period: "", strong_buy: 0, buy, hold: 0, sell, strong_sell: 0 }] }) as unknown as Analysts;
const ratios = { price: { sma200: 50 } } as unknown as Ratios;
const portfolio = (value: number) => ({
  holdings: [{ symbol: "AAPL", quantity: 1, value, avg_cost: 50 }, { symbol: "AAPL", quantity: 3, value: 0, avg_cost: 90 }, { symbol: "MSFT", quantity: 1, value: 9, avg_cost: 9 }],
  totals: { net_worth: 1000 },
}) as unknown as Portfolio;

describe("decisionPoints", () => {
  it("says nothing about sources that have not loaded", () => {
    expect(decisionPoints(NOTHING)).toEqual([]);
  });

  it.each<[string, Partial<DecisionInputs>, string, string]>([
    ["a score at the user's minimum", { safety: safety(60), profile }, "good", "decide.safety.ok"],
    ["a score under it", { safety: safety(59), profile }, "bad", "decide.safety.low"],
    ["a mild flag", { safety: safety(80, ["medium"]) }, "watch", "decide.flags"],
    ["a serious flag", { safety: safety(80, ["medium", "high"]) }, "bad", "decide.flags"],
    ["a price well under fair value", { valuation: valuation(10) }, "good", "decide.value.below"],
    ["a price close to it", { valuation: valuation(-9.9) }, "watch", "decide.value.near"],
    ["a price well over it", { valuation: valuation(-10) }, "bad", "decide.value.above"],
    ["mostly buy ratings", { analysts: analysts(6, 4) }, "good", "decide.analysts"],
    ["split ratings", { analysts: analysts(5, 5) }, "watch", "decide.analysts"],
    ["few buy ratings", { analysts: analysts(3, 7) }, "bad", "decide.analysts"],
    ["a price above the 200-day average", { ratios, price: 51 }, "good", "decide.trend.above"],
    ["a price below it", { ratios, price: 49 }, "watch", "decide.trend.below"],
    ["a position at the limit", { portfolio: portfolio(100), profile }, "good", "decide.position.ok"],
    ["a position over the limit", { portfolio: portfolio(101), profile }, "bad", "decide.position.over"],
  ])("judges %s", (_name, inputs, tone, text) => {
    expect(decisionPoints({ ...NOTHING, ...inputs })).toMatchObject([{ tone, text }]);
  });
});

describe("averageCost", () => {
  it("weights each position by its shares, and is null for a stock not held", () => {
    expect(averageCost(portfolio(1), "AAPL")).toBe(80); // (1 x 50 + 3 x 90) / 4 shares
    expect(averageCost(portfolio(1), "TSLA")).toBeNull();
  });
});
