import { api } from "../api";
import { BASE_CURRENCY, currencyOf, usdRate, type FxRates } from "../calc/currency";

/**
 * The rates needed to add up `currencies`; null when they are all dollars.
 *
 * @throws Error when rates are needed and cannot be fetched.
 */
export async function fxFor(currencies: readonly string[]): Promise<FxRates | null> {
  return currencies.every((c) => c === BASE_CURRENCY) ? null : api<FxRates>("/fx");
}

/**
 * An amount in the stock's own currency, in dollars at the latest rate.
 *
 * @throws Error when a rate is needed and cannot be fetched.
 */
export async function inDollars(symbol: string, amount: number): Promise<number> {
  const currency = currencyOf(symbol);
  return amount * usdRate(currency, (await fxFor([currency]))?.rates ?? {});
}
