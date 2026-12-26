import { localizedError } from "../i18n/current";

/** Totals, weights and risk rules are in US dollars. */
export const BASE_CURRENCY = "USD";

/** The currencies an account can be in. Matches `CURRENCIES` in `backend/app/market/fx.py`. */
export const CURRENCIES = ["USD", "ILS", "EUR", "GBP"] as const;

export interface FxRates {
  /** The day of the rates, YYYY-MM-DD. */
  readonly as_of: string;
  /** A sample-data label means the rates are made up. */
  readonly source: string;
  /** US dollars per one unit of each currency. */
  readonly rates: Readonly<Record<string, number>>;
}

/** The currency the API's prices for `symbol` are in: shekels for Tel Aviv listings, else dollars. */
export const currencyOf = (symbol: string): string => (symbol.toUpperCase().endsWith(".TA") ? "ILS" : BASE_CURRENCY);

/**
 * US dollars per one unit of `currency`.
 *
 * @throws Error when there is no rate: an amount is never counted as if it were dollars.
 */
export function usdRate(currency: string, rates: FxRates["rates"]): number {
  if (currency === BASE_CURRENCY) return 1;
  const rate = rates[currency];
  if (rate === undefined) throw localizedError(`No exchange rate for ${currency} right now, so amounts can't be added up.`);
  return rate;
}
