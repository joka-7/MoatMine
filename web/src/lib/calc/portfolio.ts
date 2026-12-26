import type { Account, HoldingRow, Portfolio } from "../api";
import { BASE_CURRENCY, currencyOf, usdRate, type FxRates } from "./currency";
import { pyRound } from "./round";
import type { BookMode, CalcAccount, CalcHolding, CalcQuote } from "./types";

export const PAPER_BROKER = "paper";

/** The accounts of one book: practice (paper) money and real money are never mixed. */
export function accountsInBook<A extends { readonly broker: string }>(accounts: readonly A[], mode: BookMode): A[] {
  return accounts.filter((a) => (a.broker === PAPER_BROKER) === (mode === "paper"));
}

/**
 * Price one book's holdings with the given quotes and total them in dollars. A holding with no quote
 * is valued at what was paid and listed under `totals.unpriced`. Its price and average cost stay in its
 * own currency; its value, cost and profit are in dollars. Cost is converted at today's rate too, so
 * profit is the stock's own move and leaves out what the currency did since the purchase.
 *
 * @throws Error when a currency in the book has no rate in `fx`.
 *
 * Twin of `build_snapshot` in `backend/app/portfolio.py`; `backend/tests/vectors/calc.json` checks both.
 */
export function buildSnapshot(
  mode: BookMode,
  accounts: readonly CalcAccount[],
  holdings: readonly CalcHolding[],
  quotes: Readonly<Record<string, CalcQuote | undefined>>,
  fx: FxRates | null = null,
): Portfolio {
  const used = [...new Set([...accounts.map((a) => a.currency), ...holdings.map((h) => currencyOf(h.symbol))])];
  const rates = new Map(used.map((c) => [c, usdRate(c, fx?.rates ?? {})] as const));
  const rateOf = (currency: string) => rates.get(currency) as number;
  let totalCost = 0;
  let totalValue = 0;
  let dayChange = 0;
  const rows = holdings.map((h) => {
    const q = quotes[h.symbol];
    const price = q ? q.price : h.avg_cost;
    const currency = currencyOf(h.symbol);
    const cost = h.quantity * h.avg_cost * rateOf(currency);
    const value = h.quantity * price * rateOf(currency);
    totalCost += cost;
    totalValue += value;
    if (q) dayChange += h.quantity * q.change * rateOf(currency);
    return {
      id: h.id,
      account_id: h.account_id,
      symbol: h.symbol,
      currency,
      quantity: h.quantity,
      avg_cost: h.avg_cost,
      price,
      value: pyRound(value),
      cost: pyRound(cost),
      pnl: pyRound(value - cost),
      pnl_pct: cost ? pyRound((value / cost - 1) * 100) : 0,
      day_change_pct: q ? q.change_pct : 0,
      opened_at: h.opened_at,
      stale: q === undefined,
    };
  });

  const cash = accounts.reduce((sum, a) => sum + a.cash * rateOf(a.currency), 0);
  const weighted: HoldingRow[] = rows.map((r) => ({ ...r, weight_pct: totalValue ? pyRound((r.value / totalValue) * 100) : 0 }));
  const unpriced = [...new Set(rows.filter((r) => r.stale).map((r) => r.symbol))].sort();

  return {
    mode,
    currency: BASE_CURRENCY,
    fx: fx && { as_of: fx.as_of, source: fx.source, rates: Object.fromEntries([...rates].filter(([c]) => c !== BASE_CURRENCY)) },
    accounts: accounts.map((a): Account => ({ id: a.id, name: a.name, broker: a.broker, currency: a.currency, cash: a.cash })),
    holdings: weighted.sort((a, b) => b.value - a.value),
    totals: {
      cash: pyRound(cash),
      invested_value: pyRound(totalValue),
      net_worth: pyRound(totalValue + cash),
      cost: pyRound(totalCost),
      pnl: pyRound(totalValue - totalCost),
      pnl_pct: totalCost ? pyRound((totalValue / totalCost - 1) * 100) : 0,
      day_change: pyRound(dayChange),
      unpriced,
    },
  };
}

export interface DailyBar {
  /** unix seconds */
  readonly t: number;
  readonly c: number;
}

/**
 * Daily value of fixed quantities, from each symbol's daily bars. Symbols trade on different days,
 * so a day missing for one symbol carries its last close forward instead of dropping it from that
 * day's total. The series starts on the first day every symbol has a price; symbols with no bars
 * at all are left out.
 *
 * Twin of `held_value_by_day` in `backend/app/portfolio.py`; `backend/tests/vectors/calc.json` checks both.
 */
export function heldValueByDay(
  series: Readonly<Record<string, readonly DailyBar[]>>,
  qty: Readonly<Record<string, number>>,
): { t: number; value: number }[] {
  const closes = Object.entries(series)
    .filter(([, bars]) => bars.length)
    .map(([s, bars]) => [s, new Map(bars.map((b) => [b.t - (b.t % 86_400), b.c] as const))] as const);
  if (!closes.length) return [];
  const first = Math.max(...closes.map(([, m]) => Math.min(...m.keys())));
  const days = [...new Set(closes.flatMap(([, m]) => [...m.keys()]))].sort((a, b) => a - b);
  const last = new Map<string, number>();
  const out: { t: number; value: number }[] = [];
  for (const day of days) {
    for (const [s, byDay] of closes) {
      const close = byDay.get(day);
      if (close !== undefined) last.set(s, close);
    }
    if (day >= first) out.push({ t: day, value: pyRound(closes.reduce((sum, [s]) => sum + (last.get(s) as number) * (qty[s] as number), 0)) });
  }
  return out;
}
