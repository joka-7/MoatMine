"use client";

import { useState } from "react";
import type { Backtest, Intent, RiskProfile, Strategy, StrategyRules, WatchList } from "@/lib/api";
import { runBacktest, saveStrategy } from "@/lib/data/strategies";
import { money, share } from "@/lib/format";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { badField, goalsOf, RANGES, read, toDraft, toRules, type Draft, type NumberField } from "@/lib/strategy/form";
import { placesFor, suggestRules, type Goals } from "@/lib/strategy/suggest";
import BacktestReport from "./BacktestReport";
import StrategyStocks from "./StrategyStocks";

const INTENTS: readonly (readonly [Intent, MessageKey])[] = [
  ["growth", "risk.intent.growth"], ["income", "risk.intent.income"], ["speculation", "risk.intent.speculation"],
  ["hedge", "risk.intent.hedge"], ["retirement", "risk.intent.retirement"], ["custom", "risk.intent.custom"],
];
const YEARS = [3, 5, 10] as const;
const FIRST_GOALS: Goals = { goal_annual_pct: 10, max_loss_pct: 15, amount: 10_000, hold_days: 365, intent: "growth" };
/** The S&P 500's long-run yearly average is about 10%; a goal well past it deserves a word. */
const AMBITIOUS_PCT = 15;

const suggested = (goals: Goals, profile: RiskProfile, symbols: readonly string[]): Draft =>
  toDraft({ ...goals, ...suggestRules(goals, profile), symbols: [...symbols] });

/** Builds one strategy: goals, stocks, rules, then a test on past prices. */
export default function StrategyEditor({ strategy, profile, lists, watched, onSaved, onClose }: {
  /** The strategy being changed, or null for a new one. */
  strategy: Strategy | null;
  profile: RiskProfile;
  lists: readonly WatchList[];
  watched: readonly string[];
  onSaved: (id: Strategy["id"]) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(strategy?.name ?? "");
  const [draft, setDraft] = useState<Draft>(() => (strategy ? toDraft(strategy.rules) : suggested(FIRST_GOALS, profile, [])));
  // until the user changes a rule, the rules follow the goals
  const [ownRules, setOwnRules] = useState(strategy !== null);
  const [years, setYears] = useState<number>(5);
  const [test, setTest] = useState<{ result: Backtest; rules: StrategyRules; years: number } | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const rules = toRules(draft);
  const bad = badField(draft);
  const goal = read(draft, "goal_annual_pct");
  const amount = read(draft, "amount");
  const position = read(draft, "max_position_pct");
  const volatility = read(draft, "max_volatility_pct");
  const stale = test !== null && (years !== test.years || JSON.stringify(rules) !== JSON.stringify(test.rules));

  const changeGoals = (next: Draft) => {
    const goals = ownRules ? null : goalsOf(next);
    // the goal fields keep what was typed; only the rules under them are filled in again
    setDraft(goals ? { ...suggested(goals, profile, next.symbols), numbers: { ...suggested(goals, profile, []).numbers, ...goalText(next) } } : next);
  };
  const changeRules = (next: Draft) => { setOwnRules(true); setDraft(next); };
  const suggestAgain = () => {
    const goals = goalsOf(draft);
    if (!goals) return;
    setOwnRules(false);
    setDraft(suggested(goals, profile, draft.symbols));
  };

  const act = async (what: "save" | "test", run: () => Promise<void>) => {
    setBusy(what);
    setSaved(false);
    setErr(null);
    try { await run(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const save = (r: StrategyRules) => act("save", async () => {
    await onSaved(await saveStrategy(name, r, strategy?.id ?? null));
    setSaved(true);
  });
  const runTest = (r: StrategyRules) => act("test", async () => {
    setTest(null);
    setTest({ result: await runBacktest(r, years), rules: r, years });
  });

  const field = (key: NumberField, label: MessageKey, hint: MessageKey, change: (next: Draft) => void) => (
    <label className="f">{t(label)}
      <input type="number" inputMode="decimal" step="any" min={RANGES[key][0]} max={RANGES[key][1]} value={draft.numbers[key]} aria-invalid={bad === key}
        onChange={(e) => change({ ...draft, numbers: { ...draft.numbers, [key]: e.target.value } })} />
      <span className="hint">{t(hint)}</span>
    </label>
  );

  return (
    <>
      <div className="card scr" style={{ marginBottom: 16 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0 }}>{strategy ? strategy.name : t("strategy.new")}</h2>
          <button type="button" className="btn" onClick={onClose}>{t("strategy.close")}</button>
        </div>

        <section className="scr-step">
          <h3><i>1</i>{t("strategy.step.goals")}</h3>
          <div className="scr-grid">
            {field("goal_annual_pct", "strategy.goal.profit", "strategy.goal.profitHint", changeGoals)}
            {field("max_loss_pct", "strategy.goal.loss", "strategy.goal.lossHint", changeGoals)}
            {field("amount", "strategy.goal.amount", "strategy.goal.amountHint", changeGoals)}
            {field("hold_days", "strategy.goal.period", "strategy.goal.periodHint", changeGoals)}
            <label className="f">{t("strategy.goal.intent")}
              <select value={draft.intent} onChange={(e) => changeGoals({ ...draft, intent: INTENTS.find(([i]) => i === e.target.value)?.[0] ?? draft.intent })}>
                {INTENTS.map(([i, label]) => <option key={i} value={i}>{t(label)}</option>)}
              </select>
              <span className="hint">{t("strategy.goal.intentHint")}</span>
            </label>
          </div>
          {goal !== null && goal > AMBITIOUS_PCT && <p className="sub">{t("strategy.goal.ambitious", { goal: share(goal) })}</p>}
        </section>

        <section className="scr-step">
          <h3><i>2</i>{t("strategy.step.stocks")}</h3>
          <StrategyStocks symbols={draft.symbols} lists={lists} watched={watched} onChange={(symbols) => setDraft({ ...draft, symbols })} />
        </section>

        <section className="scr-step">
          <h3><i>3</i>{t("strategy.step.rules")}</h3>
          <p className="sub" style={{ marginTop: 0 }}>
            {t(ownRules ? "strategy.rules.own" : "strategy.rules.suggested")}{" "}
            {ownRules && <button type="button" className="btn sm" disabled={!goalsOf(draft)} onClick={suggestAgain}>{t("strategy.rules.suggestAgain")}</button>}
          </p>
          <div className="scr-groups">
            <fieldset>
              <legend>{t("strategy.group.buy")}</legend>
              {field("max_volatility_pct", "strategy.rule.volatility", "strategy.rule.volatilityHint", changeRules)}
              {field("min_momentum_pct", "strategy.rule.momentum", "strategy.rule.momentumHint", changeRules)}
              <label className="scr-toggle">
                <input type="checkbox" checked={draft.above_sma200} onChange={(e) => changeRules({ ...draft, above_sma200: e.target.checked })} />{t("strategy.rule.trend")}
              </label>
              <label className="f">{t("strategy.rule.rank")}
                <select value={draft.rank_by} onChange={(e) => changeRules({ ...draft, rank_by: e.target.value === "momentum" ? "momentum" : "low_volatility" })}>
                  <option value="momentum">{t("strategy.rank.momentum")}</option>
                  <option value="low_volatility">{t("strategy.rank.calm")}</option>
                </select>
              </label>
            </fieldset>
            <fieldset>
              <legend>{t("strategy.group.amount")}</legend>
              {field("max_position_pct", "strategy.rule.position", "strategy.rule.positionHint", changeRules)}
              {field("review_days", "strategy.rule.review", "strategy.rule.reviewHint", changeRules)}
              {field("fee_pct", "strategy.rule.fee", "strategy.rule.feeHint", changeRules)}
            </fieldset>
            <fieldset>
              <legend>{t("strategy.group.sell")}</legend>
              {field("take_profit_pct", "strategy.rule.takeProfit", "strategy.rule.takeProfitHint", changeRules)}
              {field("stop_loss_pct", "strategy.rule.stopLoss", "strategy.rule.stopLossHint", changeRules)}
              {field("max_hold_days", "strategy.rule.maxHold", "strategy.rule.maxHoldHint", changeRules)}
            </fieldset>
          </div>
          {position !== null && amount !== null && (
            <p>
              {t("strategy.rules.perStock", { amount: money((amount * position) / 100, "USD", 0), n: placesFor(position) })}
              {draft.symbols.length > 0 && draft.symbols.length < placesFor(position) && ` ${t("strategy.rules.fewStocks", { n: draft.symbols.length })}`}
            </p>
          )}
          {position !== null && position > profile.max_position_pct && <div className="err">{t("strategy.rules.overPosition", { max: share(profile.max_position_pct) })}</div>}
          {(volatility === null || volatility > profile.max_volatility_pct) && bad !== "max_volatility_pct" && <div className="err" style={{ marginTop: 8 }}>{t("strategy.rules.overVolatility", { max: share(profile.max_volatility_pct) })}</div>}
        </section>

        <section className="scr-step">
          <h3><i>4</i>{t("strategy.step.test")}</h3>
          <div className="scr-actions">
            <label className="scr-sort">{t("strategy.test.years")}
              <select value={years} onChange={(e) => setYears(Number(e.target.value))}>
                {YEARS.map((y) => <option key={y} value={y}>{t("strategy.test.lastYears", { n: y })}</option>)}
              </select>
            </label>
            <button type="button" className="btn primary" disabled={!rules || busy !== null} onClick={() => rules && void runTest(rules)}>
              {t(busy === "test" ? "strategy.test.running" : "strategy.test.run")}
            </button>
            {!rules && <span className="sub">{bad ? t("strategy.badField", { min: RANGES[bad][0], max: RANGES[bad][1], field: t(FIELD_LABELS[bad]) }) : t("strategy.needStocks")}</span>}
          </div>
          <form className="row" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); if (rules) void save(rules); }}>
            <label className="f">{t("strategy.name")}<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("strategy.namePlaceholder")} /></label>
            <button className="btn" disabled={!rules || busy !== null}>{t("strategy.save")}</button>
          </form>
          {saved && <p className="sub" role="status">{t("strategy.saved")}</p>}
          {err && <div className="err" role="alert" style={{ marginTop: 10 }}>{err}</div>}
        </section>
      </div>

      {stale && <p className="sub" role="status">{t("strategy.test.stale")}</p>}
      {test && <BacktestReport result={test.result} amount={test.rules.amount} />}
    </>
  );
}

const FIELD_LABELS: Readonly<Record<NumberField, MessageKey>> = {
  goal_annual_pct: "strategy.goal.profit", max_loss_pct: "strategy.goal.loss", amount: "strategy.goal.amount", hold_days: "strategy.goal.period",
  max_volatility_pct: "strategy.rule.volatility", min_momentum_pct: "strategy.rule.momentum", max_position_pct: "strategy.rule.position",
  review_days: "strategy.rule.review", fee_pct: "strategy.rule.fee", take_profit_pct: "strategy.rule.takeProfit",
  stop_loss_pct: "strategy.rule.stopLoss", max_hold_days: "strategy.rule.maxHold",
};

const goalText = ({ numbers: n }: Draft) => ({ goal_annual_pct: n.goal_annual_pct, max_loss_pct: n.max_loss_pct, amount: n.amount, hold_days: n.hold_days });
