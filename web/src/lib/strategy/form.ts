import type { Intent, StrategyRules } from "../api";
import type { Goals } from "./suggest";

/** The number fields as the user is typing them. Optional rules are switched off by leaving them blank. */
export const REQUIRED = ["goal_annual_pct", "max_loss_pct", "amount", "hold_days", "max_position_pct", "review_days", "fee_pct"] as const;
export const OPTIONAL = ["take_profit_pct", "stop_loss_pct", "max_hold_days", "max_volatility_pct", "min_momentum_pct"] as const;
export type NumberField = (typeof REQUIRED)[number] | (typeof OPTIONAL)[number];

export interface Draft {
  readonly numbers: Readonly<Record<NumberField, string>>;
  readonly intent: Intent;
  readonly above_sma200: boolean;
  readonly rank_by: StrategyRules["rank_by"];
  readonly symbols: readonly string[];
}

export const MAX_SYMBOLS = 30;

/** The range of each field, as on the server: [min, max]. */
export const RANGES: Readonly<Record<NumberField, readonly [number, number]>> = {
  goal_annual_pct: [0.1, 200], max_loss_pct: [0.1, 99], amount: [1, 1_000_000_000], hold_days: [1, 3650],
  take_profit_pct: [0.1, 1000], stop_loss_pct: [0.1, 99], max_hold_days: [1, 3650], max_position_pct: [1, 100],
  max_volatility_pct: [0.1, 300], min_momentum_pct: [-100, 1000], review_days: [1, 252], fee_pct: [0, 5],
};
const WHOLE: ReadonlySet<NumberField> = new Set(["hold_days", "max_hold_days", "review_days"]);

const text = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function toDraft(r: StrategyRules): Draft {
  return {
    numbers: Object.fromEntries([...REQUIRED, ...OPTIONAL].map((k) => [k, text(r[k])])) as Record<NumberField, string>,
    intent: r.intent, above_sma200: r.above_sma200, rank_by: r.rank_by, symbols: r.symbols,
  };
}

/** The field as a number, or null when it is blank or out of range. */
export function read(draft: Draft, field: NumberField): number | null {
  const raw = draft.numbers[field].trim();
  const [min, max] = RANGES[field];
  const v = Number(raw);
  return raw === "" || Number.isNaN(v) || v < min || v > max || (WHOLE.has(field) && !Number.isInteger(v)) ? null : v;
}

/** The goals, once all of them are filled in. */
export function goalsOf(draft: Draft): Goals | null {
  const [goal_annual_pct, max_loss_pct, amount, hold_days] = [read(draft, "goal_annual_pct"), read(draft, "max_loss_pct"), read(draft, "amount"), read(draft, "hold_days")];
  if (goal_annual_pct === null || max_loss_pct === null || amount === null || hold_days === null) return null;
  return { goal_annual_pct, max_loss_pct, amount, hold_days, intent: draft.intent };
}

/** The first field whose content can't be used, or null when all are fine. */
export function badField(draft: Draft): NumberField | null {
  return REQUIRED.find((k) => read(draft, k) === null) ?? OPTIONAL.find((k) => draft.numbers[k].trim() !== "" && read(draft, k) === null) ?? null;
}

/** The rules to save or test, or null while a field can't be used or no stock is chosen. */
export function toRules(draft: Draft): StrategyRules | null {
  const goals = goalsOf(draft);
  const [max_position_pct, review_days, fee_pct] = [read(draft, "max_position_pct"), read(draft, "review_days"), read(draft, "fee_pct")];
  if (badField(draft) || !goals || max_position_pct === null || review_days === null || fee_pct === null || draft.symbols.length === 0) return null;
  return {
    ...goals, max_position_pct, review_days, fee_pct, above_sma200: draft.above_sma200, rank_by: draft.rank_by, symbols: [...draft.symbols],
    take_profit_pct: read(draft, "take_profit_pct"), stop_loss_pct: read(draft, "stop_loss_pct"), max_hold_days: read(draft, "max_hold_days"),
    max_volatility_pct: read(draft, "max_volatility_pct"), min_momentum_pct: read(draft, "min_momentum_pct"),
  };
}

/** `symbols` added to those already chosen, up to the limit. */
export const withSymbols = (chosen: readonly string[], symbols: readonly string[]): string[] =>
  [...new Set([...chosen, ...symbols.map((s) => s.toUpperCase())])].slice(0, MAX_SYMBOLS);
