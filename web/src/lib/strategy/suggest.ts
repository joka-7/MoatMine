import type { Intent, RiskProfile, StrategyRules } from "../api";

/** What the user wants, by PAPI: profit (with the loss they can take), amount, period and intent. */
export type Goals = Pick<StrategyRules, "goal_annual_pct" | "max_loss_pct" | "amount" | "hold_days" | "intent">;
export type Limits = Pick<RiskProfile, "max_position_pct" | "max_volatility_pct">;

interface Style {
  readonly maxVolatility: number;
  readonly minMomentum: number | null;
  readonly aboveAverage: boolean;
  readonly rankBy: StrategyRules["rank_by"];
  /** How many stocks to spread the money over. */
  readonly places: number;
}

const STYLES: Readonly<Record<Intent, Style>> = {
  growth: { maxVolatility: 40, minMomentum: 0, aboveAverage: true, rankBy: "momentum", places: 10 },
  income: { maxVolatility: 25, minMomentum: null, aboveAverage: false, rankBy: "low_volatility", places: 12 },
  speculation: { maxVolatility: 80, minMomentum: 10, aboveAverage: true, rankBy: "momentum", places: 5 },
  hedge: { maxVolatility: 20, minMomentum: null, aboveAverage: false, rankBy: "low_volatility", places: 12 },
  retirement: { maxVolatility: 20, minMomentum: null, aboveAverage: true, rankBy: "low_volatility", places: 15 },
  custom: { maxVolatility: 35, minMomentum: 0, aboveAverage: true, rankBy: "momentum", places: 10 },
};

const FEE_PCT = 0.1;
const MONTH_OF_TRADING = 21;

const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const oneDecimalDown = (v: number) => Math.floor(v * 10) / 10;

/**
 * Rules to start from, for the user to change. A stock is sold in profit at twice the goal for the
 * holding period, because some of the others will lose; no position or volatility limit is looser
 * than the user's own risk profile.
 */
export function suggestRules(goals: Goals, limits: Limits): Omit<StrategyRules, keyof Goals | "symbols"> {
  const style = STYLES[goals.intent];
  return {
    take_profit_pct: within(Math.round((2 * goals.goal_annual_pct * goals.hold_days) / 365), 5, 300),
    stop_loss_pct: goals.max_loss_pct,
    max_hold_days: goals.hold_days,
    max_position_pct: within(oneDecimalDown(Math.min(100 / style.places, limits.max_position_pct)), 1, 100),
    max_volatility_pct: Math.min(style.maxVolatility, limits.max_volatility_pct),
    above_sma200: style.aboveAverage,
    min_momentum_pct: style.minMomentum,
    rank_by: style.rankBy,
    review_days: within(Math.round(goals.hold_days / 3), 5, MONTH_OF_TRADING),
    fee_pct: FEE_PCT,
  };
}

/** How many stocks the rules hold at most. */
export const placesFor = (maxPositionPct: number): number => Math.floor(100 / maxPositionPct);
