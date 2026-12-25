import { describe, expect, it } from "vitest";
import type { Candle } from "./api";
import { sma } from "./chartData";

const bars = [2, 4, 6, 11].map((c, t): Candle => ({ t, o: c, h: c, l: c, c, v: 1 }));

describe("sma", () => {
  it("averages the last n closes and starts at the first full window", () => {
    expect(sma(bars, 3)).toEqual([{ time: 2, value: 4 }, { time: 3, value: 7 }]);
  });

  it("is empty when there are fewer bars than the window", () => {
    expect(sma(bars, 5)).toEqual([]);
  });
});
