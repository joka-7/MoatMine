"use client";

import { ColorType, createChart, LineSeries, PriceScaleMode } from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { Backtest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { CANVAS_COLORS, useTheme } from "@/lib/theme";

/** The rules' value over the tested years against holding the benchmark, as % change since the start. */
export default function BacktestChart({ curve, benchmark }: { curve: Backtest["curve"]; benchmark: string }) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const el = useRef<HTMLDivElement>(null);
  const C = CANVAS_COLORS[theme];

  useEffect(() => {
    if (!el.current) return;
    const colors = CANVAS_COLORS[theme];
    const chart = createChart(el.current, {
      autoSize: true,
      localization: { locale: "en-US" }, // fixed: see PriceChart
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: colors.text },
      grid: { vertLines: { visible: false }, horzLines: { color: colors.grid } },
      rightPriceScale: { borderVisible: false, mode: PriceScaleMode.Percentage },
      timeScale: { borderVisible: false },
      handleScroll: { vertTouchDrag: false },
    });
    chart.addSeries(LineSeries, { color: colors.accent, lineWidth: 2, priceLineVisible: false })
      .setData(curve.map((p) => ({ time: p.day, value: p.strategy })));
    chart.addSeries(LineSeries, { color: colors.blue, lineWidth: 2, priceLineVisible: false })
      .setData(curve.flatMap((p) => (p.benchmark === null ? [] : [{ time: p.day, value: p.benchmark }])));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [curve, theme]);

  return (
    <>
      <div className="seg" style={{ gap: 16, marginBottom: 8 }}>
        <span style={{ color: C.accent }}>● {t("strategy.result.rules")}</span>
        <span style={{ color: C.blue }}>● {t("strategy.result.hold", { symbol: benchmark })}</span>
      </div>
      <div ref={el} style={{ height: 300, direction: "ltr" }} />
    </>
  );
}
