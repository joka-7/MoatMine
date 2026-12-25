"use client";

import { AreaSeries, ColorType, createChart, UTCTimestamp } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { CANVAS_COLORS, useTheme } from "@/lib/theme";

export interface AreaPoint {
  /** unix seconds */
  readonly t: number;
  readonly value: number;
}

/** One line over time, green when it ends higher than it starts and red when lower. */
export default function AreaChart({ points, decimals = 2 }: { points: readonly AreaPoint[]; decimals?: number }) {
  const { theme } = useTheme();
  const C = CANVAS_COLORS[theme];
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = points[0], last = points.at(-1);
    if (!el.current || !first || !last) return;
    const chart = createChart(el.current, {
      autoSize: true,
      height: 260,
      // fixed locale: the default (navigator.language) can be "en-US@posix" on Linux/C locales, which Intl rejects
      localization: { locale: "en-US" },
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: C.text },
      grid: { vertLines: { visible: false }, horzLines: { color: C.grid } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
      handleScroll: { vertTouchDrag: false }, // a finger moving down the chart scrolls the page
    });
    const up = last.value >= first.value;
    chart
      .addSeries(AreaSeries, {
        lineColor: up ? C.up : C.down, topColor: `rgba(${up ? C.upFill : C.downFill},.22)`, bottomColor: "rgba(0,0,0,0)", lineWidth: 2,
        priceFormat: { type: "price", precision: decimals, minMove: 10 ** -decimals },
      })
      .setData(points.map((p) => ({ time: p.t as UTCTimestamp, value: p.value })));
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points, decimals, C]);

  return <div ref={el} style={{ height: 260 }} />;
}
