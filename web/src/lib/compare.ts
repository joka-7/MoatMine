import type { Quote, Ratios, SafetyReport, Valuation } from "./api";
import type { MessageKey } from "./i18n";
import { currencyOf } from "./calc/currency";
import { money, num, pct, share } from "./format";

/** Four columns still fit a laptop, and four stocks stay inside the free data plan's rate limit. */
export const MAX_COMPARED = 4;

/** What has loaded for one stock; a source that failed stays null and its rows show a dash. */
export interface StockFacts {
  readonly quote: Quote | null;
  readonly safety: SafetyReport | null;
  readonly valuation: Valuation | null;
  readonly ratios: Ratios | null;
}

interface Row {
  readonly label: MessageKey;
  readonly value: (f: StockFacts) => number | null | undefined;
  readonly show: (n: number | null | undefined, symbol: string) => string;
  /** Which way is better for a cautious investor; absent where neither is. */
  readonly better?: "high" | "low";
}

export const ROWS: readonly Row[] = [
  { label: "common.price", value: (f) => f.quote?.price, show: (n, symbol) => money(n, currencyOf(symbol)) },
  { label: "common.day", value: (f) => f.quote?.change_pct, show: (n) => pct(n) },
  { label: "compare.safety", value: (f) => f.safety?.score, show: (n) => num(n, 0), better: "high" },
  { label: "compare.upside", value: (f) => f.valuation?.summary.upside_pct, show: (n) => pct(n), better: "high" },
  // a negative P/E means a loss, not a bargain
  { label: "stock.ratio.pe", value: (f) => positive(f.ratios?.fundamental["pe"]), show: (n) => num(n), better: "low" },
  { label: "stock.ratio.roe", value: (f) => f.ratios?.fundamental["roe"], show: (n) => share(n), better: "high" },
  { label: "compare.netMargin", value: (f) => f.ratios?.fundamental["net_margin"], show: (n) => share(n), better: "high" },
  { label: "compare.debt", value: (f) => positive(f.ratios?.fundamental["debt_to_equity"]), show: (n) => num(n), better: "low" },
  { label: "compare.dividend", value: (f) => f.ratios?.fundamental["dividend_yield"], show: (n) => share(n) },
  { label: "compare.return1y", value: (f) => f.ratios?.price["total_return_pct"], show: (n) => pct(n), better: "high" },
  { label: "compare.volatility", value: (f) => f.ratios?.price["volatility_pct"], show: (n) => share(n), better: "low" },
  { label: "compare.drawdown", value: (f) => f.ratios?.price["max_drawdown_pct"], show: (n) => pct(n), better: "high" },
];

const positive = (n: number | null | undefined) => (n == null || n < 0 ? null : n);

/** The columns holding the row's best figure; none when there is nothing to compare or no better direction. */
export function bestColumns(values: readonly (number | null | undefined)[], better: Row["better"]): ReadonlySet<number> {
  const known = values.filter((v): v is number => v != null);
  if (!better || known.length < 2) return new Set();
  const best = better === "high" ? Math.max(...known) : Math.min(...known);
  if (known.every((v) => v === best)) return new Set();
  return new Set(values.flatMap((v, i) => (v === best ? [i] : [])));
}

/** The symbols in `?s=AAPL,MSFT`: upper-cased, without repeats, at most MAX_COMPARED. */
export function parseSymbols(param: string | null): string[] {
  const symbols = (param ?? "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  return [...new Set(symbols)].slice(0, MAX_COMPARED);
}
