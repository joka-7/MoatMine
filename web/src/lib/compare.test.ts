import { describe, expect, it } from "vitest";
import { bestColumns, parseSymbols, ROWS, type StockFacts } from "./compare";

describe("bestColumns", () => {
  it.each([
    [[1, 3, 2], "high", [1]],
    [[1, 3, 1], "low", [0, 2]],
    [[null, 3, 2], "low", [2]],
    [[5, null], "high", []], // nothing to compare it with
    [[4, 4], "high", []],
    [[1, 2], undefined, []],
  ] as const)("in %j with %s better picks %j", (values, better, expected) => {
    expect([...bestColumns(values, better)]).toEqual(expected);
  });
});

describe("parseSymbols", () => {
  it("cleans the address: case, spaces, repeats and more than four", () => {
    expect(parseSymbols(" aapl,,MSFT,AAPL,a,b,c")).toEqual(["AAPL", "MSFT", "A", "B"]);
    expect(parseSymbols(null)).toEqual([]);
  });
});

describe("ROWS", () => {
  it("doesn't let a loss-making company win on P/E", () => {
    const pe = ROWS.find((r) => r.label === "stock.ratio.pe");
    const facts = { quote: null, safety: null, valuation: null, ratios: { fundamental: { pe: -4 }, price: {}, data_source: "" } } as StockFacts;
    expect(pe?.value(facts)).toBeNull();
  });
});
