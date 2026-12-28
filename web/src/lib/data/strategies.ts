import { localizedError } from "../i18n/current";
import { api, type Backtest, type BacktestIn, type Strategy, type StrategyRules } from "../api";
import { isLocalMode } from "../localMode";
import { newId, type JsonObject } from "../store";
import { portfolioStore } from "../store/shared";

/** The user's strategies, oldest first, from this device in local mode, else from the server. */
export async function listStrategies(local: boolean): Promise<Strategy[]> {
  if (!local) return api<Strategy[]>("/strategies");
  const records = await (await portfolioStore()).list("strategies");
  return [...records]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((r) => ({ id: r.id, name: r.name, rules: r.rules as unknown as StrategyRules }));
}

/**
 * Create a strategy, or replace the one with `id`.
 *
 * @returns its id.
 * @throws Error when the name is blank.
 */
export async function saveStrategy(name: string, rules: StrategyRules, id: Strategy["id"] | null): Promise<Strategy["id"]> {
  const clean = name.trim();
  if (!clean) throw localizedError("Give the algorithm a name.");
  if (!isLocalMode()) {
    return (await api<Strategy>(id === null ? "/strategies" : `/strategies/${id}`, { method: id === null ? "POST" : "PUT", json: { name: clean, rules } })).id;
  }
  const store = await portfolioStore();
  const existing = id === null ? undefined : await store.get("strategies", String(id));
  const record = { id: existing?.id ?? newId(), name: clean, rules: { ...rules } as JsonObject, createdAt: existing?.createdAt ?? new Date().toISOString() };
  return (await store.put("strategies", record)).id;
}

export async function removeStrategy(id: Strategy["id"]): Promise<void> {
  if (isLocalMode()) await (await portfolioStore()).remove("strategies", String(id));
  else await api(`/strategies/${id}`, { method: "DELETE" });
}

/** Run the rules on past prices. Only the symbols and the rules are sent: not the amount, the name or anything the user holds. */
export function runBacktest(rules: StrategyRules, years: number): Promise<Backtest> {
  const json: BacktestIn = {
    symbols: rules.symbols, years, goal_annual_pct: rules.goal_annual_pct,
    take_profit_pct: rules.take_profit_pct ?? null, stop_loss_pct: rules.stop_loss_pct ?? null, max_hold_days: rules.max_hold_days ?? null,
    max_position_pct: rules.max_position_pct, max_volatility_pct: rules.max_volatility_pct ?? null, above_sma200: rules.above_sma200,
    min_momentum_pct: rules.min_momentum_pct ?? null, rank_by: rules.rank_by, review_days: rules.review_days, fee_pct: rules.fee_pct,
  };
  return api<Backtest>("/strategies/backtest", { method: "POST", json });
}
