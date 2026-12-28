"use client";

import Link from "next/link";
import { useState } from "react";
import StrategyEditor from "@/components/StrategyEditor";
import type { RiskProfile, Strategy, WatchList, WatchRow } from "@/lib/api";
import { getProfile } from "@/lib/data/riskProfile";
import { listStrategies, removeStrategy } from "@/lib/data/strategies";
import { listWatch } from "@/lib/data/watchlist";
import { listWatchLists } from "@/lib/data/watchLists";
import { money, share } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useLocalMode } from "@/lib/localMode";
import { useLoader } from "@/lib/useLoader";

export default function StrategiesPage() {
  const { t } = useI18n();
  const { on: local, ready } = useLocalMode();
  const { data: saved, error, reload } = useLoader<Strategy[]>(ready ? () => listStrategies(local) : null, `strategies:${local}`);
  const { data: profile, error: profileError } = useLoader<RiskProfile>(ready ? () => getProfile(local) : null, `strategy-profile:${local}`);
  const { data: lists } = useLoader<WatchList[]>(ready ? () => listWatchLists(local) : null, `strategy-lists:${local}`);
  const { data: watched } = useLoader<WatchRow[]>(ready ? () => listWatch(local) : null, `strategy-watch:${local}`);
  const [open, setOpen] = useState<Strategy["id"] | "new" | null>(null);
  const [session, setSession] = useState(0); // a new editor per opening; saving a new strategy keeps the one on screen
  const [err, setErr] = useState<string | null>(null);
  const editing = saved?.find((s) => s.id === open) ?? null;

  const openEditor = (id: Strategy["id"] | "new") => { setOpen(id); setSession((n) => n + 1); };
  const remove = async (s: Strategy) => {
    if (!window.confirm(t("strategy.confirmDelete", { name: s.name }))) return;
    try {
      setErr(null);
      await removeStrategy(s.id);
      if (open === s.id) setOpen(null);
      await reload();
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{t("strategy.title")}</h1>
          <div className="sub">{t("strategy.sub")}</div>
        </div>
        {open !== "new" && <button className="btn primary" onClick={() => openEditor("new")}>{t("strategy.new")}</button>}
      </div>
      {(err || error || profileError) && <div className="err" style={{ marginBottom: 16 }}>{err || error || profileError}</div>}

      {profile && (open === "new" || editing) && (
        <StrategyEditor key={session} strategy={editing} profile={profile} lists={lists ?? []} watched={watched?.map((w) => w.symbol) ?? []}
          onSaved={async (id) => { await reload(); setOpen(id); }} onClose={() => setOpen(null)} />
      )}

      {saved && saved.length > 0 && (
        <div className="grid g2">
          {saved.map((s) => (
            <div key={s.id} className="card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                <b>{s.name}</b>
                <div className="seg" style={{ flex: "0 1 auto" }}>
                  <button className="btn sm" onClick={() => { openEditor(s.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{t("strategy.open")}</button>
                  <button className="btn sm" onClick={() => void remove(s)}>{t("common.delete")}</button>
                </div>
              </div>
              <p className="sub" style={{ margin: "8px 0 0" }}>
                {t("strategy.summary", { goal: share(s.rules.goal_annual_pct), loss: share(s.rules.max_loss_pct), amount: money(s.rules.amount, "USD", 0), days: s.rules.hold_days, n: s.rules.symbols.length })}
              </p>
            </div>
          ))}
        </div>
      )}
      {saved?.length === 0 && open === null && <div className="card empty">{t("strategy.none")}</div>}
      <p className="sub" style={{ fontSize: 12, marginTop: 16 }}>{t("strategy.notAdvice")} <Link href="/risk-profile" style={{ textDecoration: "underline" }}>{t("strategy.profileLink")}</Link></p>
    </>
  );
}
