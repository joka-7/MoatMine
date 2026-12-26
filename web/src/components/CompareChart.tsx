"use client";

import { ColorType, createChart, LineSeries, PriceScaleMode } from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import { closes, loadBars, type LinePoint } from "@/lib/chartData";
import { isSampleData } from "@/lib/dataSource";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { CANVAS_COLORS, useTheme, type Theme } from "@/lib/theme";

const SPANS: readonly (readonly [days: number, resolution: string, label: MessageKey])[] = [
  [90, "D", "dashboard.chart.3m"], [365, "D", "dashboard.chart.1y"], [1095, "W", "dashboard.chart.3y"],
];

interface Line {
  readonly symbol: string;
  readonly points: readonly LinePoint[];
  readonly source: string;
}

/** Column and line colours, in the order the stocks were added. */
export function compareColors(theme: Theme): readonly string[] {
  const C = CANVAS_COLORS[theme];
  return [C.accent, C.blue, C.compare, C.up];
}

/** Several stocks on one chart, each as % change since the start, so different price levels compare. */
export default function CompareChart({ symbols }: { symbols: readonly string[] }) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const el = useRef<HTMLDivElement>(null);
  const [span, setSpan] = useState(SPANS[1]);
  const [lines, setLines] = useState<readonly Line[]>([]);
  const [failed, setFailed] = useState<readonly string[]>([]);
  const wanted = symbols.join(",");
  const [days, resolution] = span ?? [365, "D"];

  useEffect(() => {
    let current = true;
    const asked = wanted ? wanted.split(",") : [];
    Promise.allSettled(asked.map((s) => loadBars(s, resolution, days))).then((results) => {
      if (!current) return;
      setLines(results.flatMap((r, i) => (r.status === "fulfilled" ? [{ symbol: asked[i] ?? "", points: closes(r.value.bars), source: r.value.source }] : [])));
      setFailed(asked.filter((_, i) => results[i]?.status === "rejected"));
    });
    return () => { current = false; };
  }, [wanted, days, resolution]);

  useEffect(() => {
    if (!el.current || !lines.length) return;
    const C = CANVAS_COLORS[theme];
    const colors = compareColors(theme);
    const chart = createChart(el.current, {
      autoSize: true,
      localization: { locale: "en-US" }, // fixed: see PriceChart
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: C.text },
      grid: { vertLines: { visible: false }, horzLines: { color: C.grid } },
      rightPriceScale: { borderVisible: false, mode: PriceScaleMode.Percentage },
      timeScale: { borderVisible: false },
      handleScroll: { vertTouchDrag: false },
    });
    const order = wanted.split(",");
    for (const line of lines) {
      chart.addSeries(LineSeries, { color: colors[order.indexOf(line.symbol)] ?? C.text, lineWidth: 2, priceLineVisible: false, title: line.symbol }).setData([...line.points]);
    }
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [lines, theme, wanted]);

  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>{t("compare.chart")}</h2>
        <div className="seg" style={{ flex: "0 1 auto" }}>
          {SPANS.map((s) => <button key={s[0]} type="button" className={`btn sm ${s === span ? "on" : ""}`} aria-pressed={s === span} onClick={() => setSpan(s)}>{t(s[2])}</button>)}
        </div>
      </div>
      <div ref={el} style={{ height: 300 }} />
      {failed.length > 0 && <div className="err">{t("compare.chartFailed", { symbols: failed.join(", ") })}</div>}
      {lines.some((l) => isSampleData(l.source)) && <div className="hint">{t("header.sample")}: {t("header.sampleWhy")}</div>}
    </section>
  );
}
