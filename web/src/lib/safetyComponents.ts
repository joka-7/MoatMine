import { compactMoney, ltr, num, share } from "./format";
import type { MessageKey } from "./i18n";

interface ComponentView {
  readonly hint: MessageKey;
  readonly show?: (value: number) => string;
}

const times = (d: number) => (v: number) => ltr(`${v.toFixed(d)}×`);

// Keyed by the component names in backend/app/safety/score.py: a plain-language line for each
// part of the safety score, and its value written the way a non-expert reads it.
const VIEWS: Readonly<Record<string, ComponentView>> = {
  "Financial strength (Altman Z)": { hint: "risk.explain.altman" },
  "Quality (Piotroski F)": { hint: "risk.explain.piotroski", show: (v) => ltr(`${v}/9`) },
  "Debt (net debt / EBITDA)": { hint: "risk.explain.debt", show: times(1) },
  "Price volatility": { hint: "risk.explain.volatility", show: (v) => share(v, 0) },
  "Worst fall": { hint: "risk.explain.worstFall", show: (v) => share(v, 0) },
  "Crisis resilience": { hint: "risk.explain.resilience", show: (v) => share(v, 0) },
  "Company size": { hint: "risk.explain.size", show: (v) => compactMoney(v * 1e6) },
  "Earnings stability": { hint: "risk.explain.earnings" },
  "Valuation": { hint: "risk.explain.valuation", show: times(2) },
  "Return on capital": { hint: "risk.explain.roic", show: (v) => share(v, 1) },
  "Margin stability": { hint: "risk.explain.margin" },
  "Steady growth": { hint: "risk.explain.growth", show: (v) => share(v, 1) },
};

/** The plain-language line for a safety-score component, or null for a name this app doesn't know. */
export const componentHint = (name: string): MessageKey | null => VIEWS[name]?.hint ?? null;

/**
 * A component's value as shown in "How the score is built": market cap as "$950B", shares as "%",
 * multiples as "×". Text values (the Altman zone) go through `translate`.
 */
export function componentValue(name: string, value: unknown, translate: (text: string) => string): string {
  if (value == null) return "—";
  if (typeof value !== "number") return translate(String(value));
  const show = VIEWS[name]?.show;
  if (show) return show(value);
  return Number.isInteger(value) ? value.toLocaleString("en-US") : num(value);
}
