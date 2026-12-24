"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import AllocationPie from "@/components/AllocationPie";
import BookToggle, { PaperNotice } from "@/components/BookToggle";
import { HoldingsBlock, StatsBlock, TargetsBlock } from "@/components/DashboardBlocks";
import DashboardCustomiser from "@/components/DashboardCustomiser";
import MarketStrip from "@/components/MarketStrip";
import MixedCurrencyNotice from "@/components/MixedCurrencyNotice";
import NewsFeed from "@/components/NewsFeed";
import ValueChart from "@/components/ValueChart";
import { Evaluation, Portfolio, RiskProfile } from "@/lib/api";
import type { SectionId } from "@/lib/dashboardLayout";
import { getPortfolio, LOCAL_BOOK } from "@/lib/data/portfolio";
import { getProfile } from "@/lib/data/riskProfile";
import { evaluateTargets } from "@/lib/data/targets";
import { time } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useLocalMode } from "@/lib/localMode";
import { useBookMode } from "@/lib/useBookMode";
import { useDashboardLayout } from "@/lib/useDashboardLayout";
import { useIntroSeen } from "@/lib/useIntroSeen";
import { useLoader } from "@/lib/useLoader";

/** Blocks that take two of the three columns, or all three; the rest take one. */
const WIDTH: Partial<Record<SectionId, string>> = { stats: "span3", market: "span3", chart: "span2", holdings: "span2", news: "span3" };

export default function Dashboard() {
  const [chosenMode, setMode] = useBookMode();
  const { on: local, ready } = useLocalMode();
  const mode = local ? LOCAL_BOOK : chosenMode;
  const { data: p, error, loading, updatedAt, reload } = useLoader<Portfolio>(ready ? () => getPortfolio(mode, local) : null, `portfolio:${mode}:${local}`, { refreshMs: 60_000 });
  const { data: evals } = useLoader<Evaluation[]>(ready ? () => evaluateTargets(local) : null, `evaluations:${local}`, { refreshMs: 5 * 60_000 });
  const { data: profile } = useLoader<RiskProfile>(ready ? () => getProfile(local) : null, `profile:${local}`);
  const [layout, setLayout] = useDashboardLayout();
  const [customising, setCustomising] = useState(false);
  const { t, lang } = useI18n();
  const router = useRouter();
  const { seen } = useIntroSeen();
  // a first visit opens the welcome tour; leaving it marks it seen, so this runs once
  useEffect(() => {
    if (seen === false) router.replace("/welcome");
  }, [seen, router]);

  const block = (id: SectionId): ReactNode => {
    switch (id) {
      case "stats": return <StatsBlock totals={p?.totals} />;
      case "market": return <MarketStrip />;
      case "chart": return <ValueChart mode={mode} local={local} />;
      case "allocation": return <div className="card"><h2>{t("dashboard.allocation")}</h2>{p && <AllocationPie holdings={p.holdings} cash={p.totals.cash} />}</div>;
      case "holdings": return <HoldingsBlock portfolio={p} />;
      case "targets": return <TargetsBlock evaluations={evals} paper={mode === "paper"} />;
      case "news": return <NewsFeed />;
    }
  };
  const shown = layout.filter((s) => s.visible);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{t("dashboard.title")}</h1>
          <button type="button" className="linkbtn sub" disabled={loading} title={t("header.refresh")} onClick={() => void reload()}>
            {updatedAt ? t("header.updated", { time: time(updatedAt, lang) }) : t("common.loading")} ↻
          </button>
        </div>
        <div className="seg">
          {!local && <BookToggle mode={mode} onChange={setMode} />}
          <button type="button" className={`btn sm ${customising ? "on" : ""}`} aria-expanded={customising} onClick={() => setCustomising(!customising)}>{t("layout.customise")}</button>
        </div>
      </div>

      {customising && <DashboardCustomiser layout={layout} onChange={setLayout} onClose={() => setCustomising(false)} />}
      {profile && !profile.saved && (
        <div className="card callout">
          <div>
            <b>{t("dashboard.profileFirst")}</b>{" "}
            <span className="sub">{t("dashboard.profileWhy")}</span>
          </div>
          <Link href="/risk-profile" className="btn primary">{t("dashboard.start")}</Link>
        </div>
      )}
      {mode === "paper" && <PaperNotice />}
      <MixedCurrencyNotice portfolio={p} />
      {!!p?.totals.unpriced.length && (
        <div className="err" style={{ marginBottom: 16 }}>{t("dashboard.unpriced", { symbols: p.totals.unpriced.join(", ") })}</div>
      )}
      {error && <div className="err" style={{ marginBottom: 16 }}>{t("common.apiUnreachable", { error })}</div>}

      <div className="grid g3 dash">
        {shown.map(({ id }) => <div key={id} className={WIDTH[id]}>{block(id)}</div>)}
      </div>
      {!shown.length && <div className="empty">{t("layout.empty")}</div>}
    </>
  );
}
