import type { AreaPoint } from "@/components/AreaChart";
import type { components } from "./api-schema";
import type { MessageKey } from "./i18n";

export type FxHistory = components["schemas"]["FxHistoryOut"];

/** Yahoo's symbols for the indices themselves, in points (the dashboard strip shows funds that track them). */
export const INDICES: readonly (readonly [symbol: string, label: MessageKey])[] = [
  ["TA35.TA", "markets.ta35"], ["^TA125.TA", "markets.ta125"], ["^GSPC", "market.sp500"],
  ["^IXIC", "markets.nasdaq"], ["^DJI", "market.dow"], ["^RUT", "market.small"],
];

export const FOREIGN: readonly (readonly [currency: string, label: MessageKey])[] = [
  ["USD", "markets.usd"], ["EUR", "markets.eur"], ["GBP", "markets.gbp"],
];

/** Shekels per one unit of `currency` on each published day, oldest first. */
export function shekelRates(history: FxHistory, currency: string): AreaPoint[] {
  return history.days.flatMap(({ as_of, rates }) => {
    const unit = rates[currency], shekel = rates["ILS"];
    return unit && shekel ? [{ t: Date.parse(as_of) / 1000, value: unit / shekel }] : [];
  });
}

/** The percent change between the last two points; null with fewer than two. */
export function lastChangePct(points: readonly AreaPoint[]): number | null {
  const last = points.at(-1), before = points.at(-2);
  return last && before ? (last.value / before.value - 1) * 100 : null;
}
