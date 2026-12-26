"use client";

import Link from "next/link";
import type { Evaluation, Portfolio } from "@/lib/api";
import { money, pct, tone } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

export function StatsBlock({ totals }: { totals: Portfolio["totals"] | undefined }) {
  const { t } = useI18n();
  return (
    <div className="grid g4 stats">
      <Stat label={t("dashboard.netWorth")} value={money(totals?.net_worth)} />
      <Stat label={t("dashboard.totalPnl")} value={money(totals?.pnl)} delta={pct(totals?.pnl_pct)} d={totals?.pnl} />
      <Stat label={t("dashboard.today")} value={money(totals?.day_change)} d={totals?.day_change} />
      <Stat label={t("common.cash")} value={money(totals?.cash)} />
    </div>
  );
}

function Stat({ label, value, delta, d }: { label: string; value: string; delta?: string; d?: number }) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className={`value ${d !== undefined ? tone(d) : ""}`}>{value}</div>
      {delta && <div className={`delta ${tone(d)}`}>{delta}</div>}
    </div>
  );
}

export function HoldingsBlock({ portfolio: p }: { portfolio: Portfolio | null }) {
  const { t } = useI18n();
  return (
    <div className="card">
      <h2>{t("dashboard.holdings")}</h2>
      {p && !p.holdings.length ? (
        <div className="empty">{t("dashboard.noHoldings")} <Link href="/portfolio" style={{ color: "var(--accent)" }}>{t("dashboard.addOne")}</Link></div>
      ) : (
        <div className="scroll-x">
          <table className="stack">
            <thead>
              <tr><th>{t("common.symbol")}</th><th className="n">{t("common.price")}</th><th className="n">{t("common.day")}</th><th className="n">{t("common.value")}</th><th className="n">{t("common.pnl")}</th><th className="n">{t("dashboard.weight")}</th></tr>
            </thead>
            <tbody>
              {p?.holdings.map((h) => (
                <tr key={h.id}>
                  <td><Link href={`/stock?s=${encodeURIComponent(h.symbol)}`} className="sym">{h.symbol}</Link></td>
                  <td className="n" data-label={t("common.price")}>{money(h.price, h.currency)}</td>
                  <td className={`n ${tone(h.day_change_pct)}`} data-label={t("common.day")}>{pct(h.day_change_pct)}</td>
                  <td className="n" data-label={t("common.value")}>{money(h.value)}</td>
                  <td className={`n wide ${tone(h.pnl)}`} data-label={t("common.pnl")}>{money(h.pnl)} <span className="sub">{pct(h.pnl_pct)}</span></td>
                  <td className="n" data-label={t("dashboard.weight")}>{h.weight_pct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function TargetsBlock({ evaluations, paper }: { evaluations: readonly Evaluation[] | null; paper: boolean }) {
  const { t, ts } = useI18n();
  return (
    <div className="card">
      <h2>{t("dashboard.targets")}</h2>
      {paper && <div className="sub" style={{ fontSize: 12, marginBottom: 6 }}>{t("dashboard.targetsRealOnly")}</div>}
      {!evaluations?.length && <div className="empty"><Link href="/targets" style={{ color: "var(--accent)" }}>{t("dashboard.setTarget")}</Link></div>}
      {evaluations?.map((e) => (
        <Link key={e.target_id} href="/targets" style={{ display: "block", padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>{ts(e.name)} <span className="sub">{e.symbol ?? t("common.portfolio")}</span></span>
            <span className={`chip ${e.breaches.length ? "above_max" : "ok"}`}>{e.breaches.length ? t("dashboard.breaches", { n: e.breaches.length }) : t("dashboard.inRange")}</span>
          </div>
          {e.checks.profit.progress_pct != null && (
            <div className="bar" style={{ marginTop: 6 }}><span style={{ width: `${Math.max(0, Math.min(100, e.checks.profit.progress_pct))}%` }} /></div>
          )}
        </Link>
      ))}
    </div>
  );
}
