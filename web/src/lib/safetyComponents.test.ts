import { describe, expect, it } from "vitest";
import { componentHint, componentValue } from "./safetyComponents";

const iso = (s: string) => `⁦${s}⁩`;
const upper = (s: string) => s.toUpperCase();

describe("componentValue", () => {
  it.each([
    ["Company size", 950_000, iso("$950B")],
    ["Price volatility", 23.4, iso("23%")],
    ["Worst fall", -35.2, iso("-35%")],
    ["Valuation", 1.914, iso("1.91×")],
    ["Debt (net debt / EBITDA)", 0.83, iso("0.8×")],
    ["Quality (Piotroski F)", 7, iso("7/9")],
    ["Financial strength (Altman Z)", "safe", "SAFE"],
    ["Earnings stability", 8, "8"],
    ["Something new", 2.345, iso("2.35")],
    ["Company size", null, "—"],
  ] as const)("%s %s → %s", (name, value, expected) => {
    expect(componentValue(name, value, upper)).toBe(expected);
  });
});

describe("componentHint", () => {
  it.each([
    ["Financial strength (Altman Z)", "risk.explain.altman"],
    ["Steady growth", "risk.explain.growth"],
    ["Something new", null],
  ] as const)("%s → %s", (name, expected) => {
    expect(componentHint(name)).toBe(expected);
  });
});
