"use client";

import type { Backtest } from "@/lib/api";
import { isSampleData } from "@/lib/dataSource";
import { date, money, pct, share, tone } from "@/lib/format";
import { useI18n, type MessageKey } from "@/lib/i18n";
import BacktestChart from "./BacktestChart";

type Reason = NonNullable<Backtest["trades"][number]["reason"]>;

const REASONS: Readonly<Record<Reason, MessageKey>> = {
  take_profit: "strategy.exit.take_profit", stop_loss: "strategy.exit.stop_loss", period: "strategy.exit.period", rules: "strategy.exit.rules",
};
const isReason = (key: string): key is Reason => key in REASONS;

function Row({ label, rules, hold, signed = false }: { label: string; rules: number | null; hold: number | null | undefined; signed?: boolean }) {
  const show = (v: number | null | undefined) => (signed ? pct(v) : share(v, 1));
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className={`n ${signed ? tone(rules) : ""}`}>{show(rules)}</td>
      <td className={`n ${signed ? tone(hold) : ""}`}>{show(hold)}</td>
    </tr>
  );
}

/** What the rules would have done on past prices, how often they met the goal, and what the test can't tell. */
export default function BacktestReport({ result, amount }: { result: Backtest; amount: number }) {
  const { t, lang } = useI18n();
  const { strategy, benchmark, goal } = result;
  const hold = t("strategy.result.hold", { symbol: result.benchmark_symbol });
  const end = (returnPct: number) => money(amount * (1 + returnPct / 100), "USD", 0);
  return (
    <section className="card" aria-label={t("strategy.result.title")} style={{ marginBottom: 16 }}>
      <h2>{t("strategy.result.title")}</h2>
      {isSampleData(result.data_source) && <div className="err" style={{ marginBottom: 12 }}>{t("strategy.result.sample")}</div>}
      <p>
        {t("strategy.result.money", { start: date(result.start, lang), amount: money(amount, "USD", 0), end: end(strategy.total_return_pct) })}
        {benchmark && ` ${t("strategy.result.moneyHold", { symbol: result.benchmark_symbol, end: end(benchmark.total_return_pct) })}`}
      </p>
      <p>
        {goal.periods > 0
          ? t("strategy.result.goal", { goal: share(goal.annual_pct), reached: goal.reached, periods: goal.periods, lost: goal.lost, best: pct(goal.best_pct), worst: pct(goal.worst_pct) })
          : t("strategy.result.goalShort")}
      </p>
      <BacktestChart curve={result.curve} benchmark={result.benchmark_symbol} />
      <div className="scroll-x compare" style={{ marginTop: 12 }}>
        <table>
          <thead><tr><th /><th className="n">{t("strategy.result.rules")}</th><th className="n">{hold}</th></tr></thead>
          <tbody>
            <Row label={t("strategy.result.total")} rules={strategy.total_return_pct} hold={benchmark?.total_return_pct} signed />
            <Row label={t("strategy.result.annual")} rules={strategy.annual_return_pct} hold={benchmark?.annual_return_pct} signed />
            <Row label={t("strategy.result.worstFall")} rules={strategy.max_drawdown_pct} hold={benchmark?.max_drawdown_pct} signed />
            <Row label={t("strategy.result.volatility")} rules={strategy.volatility_pct} hold={benchmark?.volatility_pct} />
          </tbody>
        </table>
      </div>
      <p className="sub">
        {t("strategy.result.invested", { invested: share(result.invested_pct, 0) })}{" "}
        {result.win_rate_pct !== null && t("strategy.result.trades", { n: result.trades_closed, won: share(result.win_rate_pct, 0) })}{" "}
        {Object.entries(result.exits).map(([key, n]) => (isReason(key) ? `${t(REASONS[key])}: ${n}` : "")).filter(Boolean).join(" · ")}
      </p>
      {result.skipped.length > 0 && <p className="sub">{t("strategy.result.skipped", { symbols: result.skipped.join(", ") })}</p>}

      <details className="more">
        <summary>{t("strategy.result.showTrades", { n: result.trades.length })}</summary>
        <div className="scroll-x">
          <table className="stack">
            <thead><tr><th>{t("common.symbol")}</th><th>{t("strategy.trade.bought")}</th><th>{t("strategy.trade.sold")}</th><th className="n">{t("strategy.trade.result")}</th><th>{t("strategy.trade.why")}</th></tr></thead>
            <tbody>
              {result.trades.map((x) => (
                <tr key={`${x.symbol}-${x.bought}`}>
                  <td className="sym">{x.symbol}</td>
                  <td data-label={t("strategy.trade.bought")}>{date(x.bought, lang)}</td>
                  <td data-label={t("strategy.trade.sold")}>{x.sold ? date(x.sold, lang) : t("strategy.trade.open")}</td>
                  <td className={`n ${tone(x.return_pct)}`} data-label={t("strategy.trade.result")}>{pct(x.return_pct)}</td>
                  <td data-label={t("strategy.trade.why")}>{x.reason ? t(REASONS[x.reason]) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <div className="lesson" style={{ margin: "12px 0 0" }}>
        <b>{t("strategy.limits.title")}</b>
        <ul className="sub" style={{ margin: "6px 0 0", paddingInlineStart: 20 }}>
          <li>{t("strategy.limits.past")}</li>
          <li>{t("strategy.limits.survivors")}</li>
          <li>{t("strategy.limits.tuning")}</li>
          <li>{t("strategy.limits.leftOut")}</li>
        </ul>
      </div>
    </section>
  );
}
