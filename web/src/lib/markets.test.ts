import { describe, expect, it } from "vitest";
import { lastChangePct, shekelRates, type FxHistory } from "./markets";

const day = (as_of: string, rates: Record<string, number>) => ({ as_of, rates });
const history = (days: FxHistory["days"]): FxHistory => ({ source: "ecb", days });

describe("shekelRates", () => {
  it("gives shekels per unit of the currency for each day", () => {
    const h = history([day("2026-01-01", { USD: 1, ILS: 0.25, EUR: 1.2 }), day("2026-01-02", { USD: 1, ILS: 0.2, EUR: 1.2 })]);
    expect(shekelRates(h, "USD")).toEqual([{ t: 1_767_225_600, value: 4 }, { t: 1_767_312_000, value: 5 }]);
    expect(shekelRates(h, "EUR").map((p) => p.value)).toEqual([4.8, 6].map((v) => expect.closeTo(v)));
  });

  it("leaves out a day without the currency", () => {
    expect(shekelRates(history([day("2026-01-01", { USD: 1, ILS: 0.25 })]), "GBP")).toEqual([]);
  });
});

describe("lastChangePct", () => {
  it.each([
    [[4, 5], 25],
    [[8, 5, 4], -20],
    [[4], null],
    [[], null],
  ])("of %j is %s", (values, expected) => {
    const out = lastChangePct(values.map((value, t) => ({ t, value })));
    if (expected === null) expect(out).toBeNull();
    else expect(out).toBeCloseTo(expected);
  });
});
