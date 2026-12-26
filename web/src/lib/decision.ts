import type { Analysts, Portfolio, Ratios, RiskProfile, SafetyReport, Valuation } from "./api";
import type { MessageKey } from "./i18n";
import type { Vars } from "./i18n/translate";
import { currencyOf } from "./calc/currency";
import { money, pct, share } from "./format";

/**
 * The few facts that matter before deciding on a stock, each compared with the user's own rules or
 * with a plain threshold. It deliberately gives no overall verdict: the app informs, it doesn't advise.
 */

export type PointTone = "good" | "watch" | "bad";
export type PointTab = "safety" | "valuation" | "analysts" | "overview";

export interface DecisionPoint {
  readonly id: "safety" | "flags" | "value" | "analysts" | "trend" | "position";
  readonly tone: PointTone;
  readonly text: MessageKey;
  readonly vars: Vars;
  /** The stock-page tab with the detail behind this point. */
  readonly tab: PointTab;
}

/** Whatever has loaded so far; a missing source leaves its point out rather than guessing. */
export interface DecisionInputs {
  readonly symbol: string;
  readonly safety: SafetyReport | null;
  readonly profile: RiskProfile | null;
  readonly valuation: Valuation | null;
  readonly analysts: Analysts | null;
  readonly ratios: Ratios | null;
  readonly price: number | null;
  readonly portfolio: Portfolio | null;
}

const FAIR_BAND_PCT = 10; // models disagree by more than this, so a smaller gap means nothing
const MOSTLY_BUY_PCT = 60;
const FEW_BUY_PCT = 30;

function safetyPoint({ safety, profile }: DecisionInputs): DecisionPoint | null {
  if (safety?.score == null || !profile) return null;
  const ok = safety.score >= profile.min_safety_score;
  return { id: "safety", tone: ok ? "good" : "bad", text: ok ? "decide.safety.ok" : "decide.safety.low", vars: { score: safety.score, min: profile.min_safety_score }, tab: "safety" };
}

function flagsPoint({ safety }: DecisionInputs): DecisionPoint | null {
  if (!safety?.flags.length) return null;
  const serious = safety.flags.some((f) => f.severity === "high");
  return { id: "flags", tone: serious ? "bad" : "watch", text: "decide.flags", vars: { n: safety.flags.length }, tab: "safety" };
}

function valuePoint({ symbol, valuation }: DecisionInputs): DecisionPoint | null {
  const { fair_value: fair, upside_pct: gap } = valuation?.summary ?? {};
  if (fair == null || gap == null) return null;
  const worth = money(fair, currencyOf(symbol));
  const vars = { fair: worth, gap: share(Math.abs(gap), 0) };
  if (gap >= FAIR_BAND_PCT) return { id: "value", tone: "good", text: "decide.value.below", vars, tab: "valuation" };
  if (gap <= -FAIR_BAND_PCT) return { id: "value", tone: "bad", text: "decide.value.above", vars, tab: "valuation" };
  return { id: "value", tone: "watch", text: "decide.value.near", vars: { fair: worth }, tab: "valuation" };
}

function analystsPoint({ analysts }: DecisionInputs): DecisionPoint | null {
  const r = analysts?.recommendations[0];
  const total = r ? r.strong_buy + r.buy + r.hold + r.sell + r.strong_sell : 0;
  if (!r || !total) return null;
  const buy = Math.round(((r.strong_buy + r.buy) / total) * 100);
  return { id: "analysts", tone: buy >= MOSTLY_BUY_PCT ? "good" : buy <= FEW_BUY_PCT ? "bad" : "watch", text: "decide.analysts", vars: { buy, total }, tab: "analysts" };
}

function trendPoint({ symbol, ratios, price }: DecisionInputs): DecisionPoint | null {
  const average = ratios?.price["sma200"];
  if (price == null || !average) return null;
  const above = price >= average;
  return { id: "trend", tone: above ? "good" : "watch", text: above ? "decide.trend.above" : "decide.trend.below", vars: { average: money(average, currencyOf(symbol)) }, tab: "overview" };
}

function positionPoint({ symbol, portfolio, profile }: DecisionInputs): DecisionPoint | null {
  const held = portfolio?.holdings.filter((h) => h.symbol === symbol) ?? [];
  if (!held.length || !portfolio?.totals.net_worth || !profile) return null;
  const value = held.reduce((sum, h) => sum + h.value, 0);
  const cost = held.reduce((sum, h) => sum + h.cost, 0);
  const weight = (value / portfolio.totals.net_worth) * 100;
  const over = weight > profile.max_position_pct;
  const vars = { weight: share(weight, 1), max: share(profile.max_position_pct), pnl: cost ? pct((value / cost - 1) * 100) : "—" };
  return { id: "position", tone: over ? "bad" : "good", text: over ? "decide.position.over" : "decide.position.ok", vars, tab: "safety" };
}

export function decisionPoints(inputs: DecisionInputs): DecisionPoint[] {
  return [safetyPoint, flagsPoint, valuePoint, analystsPoint, trendPoint, positionPoint]
    .map((point) => point(inputs))
    .filter((p): p is DecisionPoint => p !== null);
}

/** What the user paid per share, in the stock's own currency, across all their positions in `symbol`; null when they hold none. */
export function averageCost(portfolio: Portfolio | null, symbol: string): number | null {
  const held = portfolio?.holdings.filter((h) => h.symbol === symbol) ?? [];
  const quantity = held.reduce((sum, h) => sum + h.quantity, 0);
  return quantity ? held.reduce((sum, h) => sum + h.quantity * h.avg_cost, 0) / quantity : null;
}
