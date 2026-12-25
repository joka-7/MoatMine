"use client";

import { useEffect, useState } from "react";
import { portfolioHistory } from "@/lib/data/history";
import type { BookMode } from "@/lib/useBookMode";
import { isSampleData } from "@/lib/dataSource";
import { useI18n, type MessageKey } from "@/lib/i18n";
import AreaChart from "./AreaChart";

const SPANS = [30, 90, 180, 365, 1095] as const;
const LABEL: Record<(typeof SPANS)[number], MessageKey> = {
  30: "dashboard.chart.1m", 90: "dashboard.chart.3m", 180: "dashboard.chart.6m", 365: "dashboard.chart.1y", 1095: "dashboard.chart.3y",
};

export default function ValueChart({ mode, local = false }: { mode: BookMode; local?: boolean }) {
  const { t } = useI18n();
  const [days, setDays] = useState<number>(180);
  const [points, setPoints] = useState<{ t: number; value: number }[] | null>(null);
  const [source, setSource] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true; // drop the response if days/mode changed before it arrived
    setPoints(null); // and don't keep drawing the previous book's line meanwhile
    setError(null);
    portfolioHistory(days, mode, local)
      .then(({ points: data, source: label }) => { if (current) { setPoints(data); setSource(label); } })
      .catch((e: unknown) => { if (current) { setPoints([]); setError(local ? (e as Error).message : null); } }); // a failed server call shows the empty state, as before
    return () => { current = false; };
  }, [days, mode, local]);

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>{t("dashboard.chart.title")}</h2>
        <div className="seg" style={{ flex: "0 1 auto" }}>
          {SPANS.map((d) => (
            <button key={d} className={`btn sm ${d === days ? "on" : ""}`} onClick={() => setDays(d)}>{t(LABEL[d])}</button>
          ))}
        </div>
      </div>
      {error && <div className="err" style={{ marginBottom: 8 }}>{t("common.apiUnreachable", { error })}</div>}
      {points && !points.length ? <div className="empty">{t("dashboard.chart.empty")}</div> : points ? <AreaChart points={points} /> : <div style={{ height: 260 }} />}
      <div className="sub" style={{ fontSize: 12 }}>{t(isSampleData(source) ? "dashboard.chart.noteSample" : "dashboard.chart.note")}</div>
    </div>
  );
}
