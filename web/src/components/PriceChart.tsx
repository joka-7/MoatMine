"use client";

import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  UTCTimestamp,
  createChart,
} from "lightweight-charts";
import { useEffect, useRef, useState } from "react";
import type { Candle } from "@/lib/api";
import { closes, loadBars, sma } from "@/lib/chartData";
import { isSampleData } from "@/lib/dataSource";
import { num } from "@/lib/format";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { CANVAS_COLORS, useTheme } from "@/lib/theme";
import SymbolSearch from "./SymbolSearch";

const RANGES = [
  { id: "1D", res: "5", days: 1, unit: "stock.range.days", n: 1 },
  { id: "5D", res: "15", days: 5, unit: "stock.range.days", n: 5 },
  { id: "1M", res: "60", days: 30, unit: "stock.range.months", n: 1 },
  { id: "6M", res: "D", days: 182, unit: "stock.range.months", n: 6 },
  { id: "1Y", res: "D", days: 365, unit: "stock.range.years", n: 1 },
  { id: "5Y", res: "W", days: 1825, unit: "stock.range.years", n: 5 },
] as const;

/** Open, high, low and close of the bar under the pointer, or of the newest one. */
function Legend({ bar }: { bar: Candle | undefined }) {
  const { t } = useI18n();
  if (!bar) return null;
  const figures: readonly (readonly [MessageKey, number])[] = [["chart.open", bar.o], ["chart.high", bar.h], ["chart.low", bar.l], ["chart.close", bar.c]];
  return (
    <div className="chart-legend num">
      {figures.map(([label, value]) => <span key={label}><span className="sub">{t(label)}</span> {num(value)}</span>)}
    </div>
  );
}

/** `cost` draws a line at what the user paid per share. */
export default function PriceChart({ symbol, cost = null }: { symbol: string; cost?: number | null }) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const C = CANVAS_COLORS[theme];
  const el = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]>(RANGES[4]);
  const [kind, setKind] = useState<"candle" | "line">("candle");
  const [overlays, setOverlays] = useState({ sma20: true, sma50: false, volume: true });
  const [bars, setBars] = useState<Candle[]>([]);
  const [source, setSource] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const [other, setOther] = useState<string | null>(null);
  const [otherBars, setOtherBars] = useState<Candle[]>([]);
  const [otherSource, setOtherSource] = useState("");
  const [otherErr, setOtherErr] = useState<string | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    let current = true;
    setHovered(null);
    loadBars(symbol, range.res, range.days)
      .then((r) => { if (current) { setBars(r.bars); setSource(r.source); setErr(null); } })
      .catch((e: unknown) => { if (current) setErr((e as Error).message); });
    return () => { current = false; };
  }, [symbol, range]);

  useEffect(() => {
    setOtherBars([]);
    setOtherSource("");
    setOtherErr(null);
    if (!other) return;
    let current = true;
    loadBars(other, range.res, range.days)
      .then((r) => { if (current) { setOtherBars(r.bars); setOtherSource(r.source); } })
      .catch((e: unknown) => { if (current) setOtherErr((e as Error).message); });
    return () => { current = false; };
  }, [other, range]);

  useEffect(() => {
    if (!el.current || !bars.length) return;
    const comparing = otherBars.length > 0; // both lines then show % change since the first bar on screen
    const chart = createChart(el.current, {
      autoSize: true,
      // fixed locale: the default (navigator.language) can be "en-US@posix" on Linux/C locales, which Intl rejects
      localization: { locale: "en-US" },
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: C.text, fontFamily: "ui-monospace, Menlo, monospace" },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: C.grid, mode: comparing ? PriceScaleMode.Percentage : PriceScaleMode.Normal },
      timeScale: { borderColor: C.grid, timeVisible: range.res !== "D" && range.res !== "W", rightOffset: 4 },
      handleScroll: { vertTouchDrag: false }, // a finger moving down the chart scrolls the page
      handleScale: true, // mouse wheel / pinch zoom, drag to pan
    });
    chartRef.current = chart;

    const main = kind === "candle" ? chart.addSeries(CandlestickSeries, {
        upColor: C.up, downColor: C.down, borderVisible: false, wickUpColor: C.up, wickDownColor: C.down,
      }) : chart.addSeries(AreaSeries, {
        lineColor: C.accent, topColor: `rgba(${C.accentFill},0.25)`, bottomColor: `rgba(${C.accentFill},0)`, lineWidth: 2,
      });
    main.setData(kind === "candle" ? bars.map((b) => ({ time: b.t as UTCTimestamp, open: b.o, high: b.h, low: b.l, close: b.c })) : closes(bars));
    if (comparing) chart.addSeries(LineSeries, { color: C.compare, lineWidth: 2, priceLineVisible: false, title: other ?? "" }).setData(closes(otherBars));
    if (cost !== null && !comparing) main.createPriceLine({ price: cost, color: C.blue, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: t("chart.myCost") });
    if (overlays.sma20 && !comparing) chart.addSeries(LineSeries, { color: C.blue, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }).setData(sma(bars, 20));
    if (overlays.sma50 && !comparing) chart.addSeries(LineSeries, { color: C.compare, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }).setData(sma(bars, 50));
    if (overlays.volume) {
      const vol = chart.addSeries(HistogramSeries, { priceScaleId: "", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vol.setData(bars.map((b) => ({ time: b.t as UTCTimestamp, value: b.v, color: b.c >= b.o ? `rgba(${C.upFill},0.35)` : `rgba(${C.downFill},0.35)` })));
    }
    chart.subscribeCrosshairMove(({ logical }) => setHovered(logical == null ? null : Math.round(logical)));
    chart.timeScale().fitContent();
    return () => { chart.remove(); chartRef.current = null; };
  }, [bars, otherBars, other, cost, kind, overlays, range.res, C, t]);

  const zoom = (factor: number) => {
    const ts = chartRef.current?.timeScale();
    const r = ts?.getVisibleLogicalRange();
    if (!ts || !r) return;
    const mid = (r.from + r.to) / 2;
    const half = Math.max(5, ((r.to - r.from) / 2) * factor);
    ts.setVisibleLogicalRange({ from: mid - half, to: mid + half });
  };

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <div className="seg">
          {RANGES.map((r) => (
            <button key={r.id} className={`btn sm ${r.id === range.id ? "on" : ""}`} onClick={() => setRange(r)}>{t(r.unit, { n: r.n })}</button>
          ))}
        </div>
        <div className="seg">
          <button className={`btn sm ${kind === "candle" ? "on" : ""}`} onClick={() => setKind("candle")}>{t("stock.chart.candles")}</button>
          <button className={`btn sm ${kind === "line" ? "on" : ""}`} onClick={() => setKind("line")}>{t("stock.chart.line")}</button>
          {(["sma20", "sma50", "volume"] as const).map((k) => (
            <button key={k} className={`btn sm ${overlays[k] ? "on" : ""}`} onClick={() => setOverlays((o) => ({ ...o, [k]: !o[k] }))}>
              {k === "volume" ? t("stock.chart.volume") : k.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="seg">
          <button className="btn sm" title={t("stock.chart.zoomIn")} onClick={() => zoom(0.6)}>＋</button>
          <button className="btn sm" title={t("stock.chart.zoomOut")} onClick={() => zoom(1.6)}>－</button>
          <button className="btn sm" title={t("stock.chart.reset")} onClick={() => chartRef.current?.timeScale().fitContent()}>{t("stock.chart.fit")}</button>
        </div>
      </div>
      <div className="chart-tools">
        <Legend bar={(hovered === null ? undefined : bars[hovered]) ?? bars.at(-1)} />
        {other
          ? <button type="button" className="btn sm on" onClick={() => setOther(null)}>{t("chart.stopCompare", { symbol: other })} ×</button>
          : <SymbolSearch placeholder={t("chart.compareWith")} onPick={setOther} />}
      </div>
      {other && otherErr && <div className="err">{t("chart.compareFailed", { symbol: other, error: otherErr })}</div>}
      {err ? <div className="err">{err}</div> : <div ref={el} className="price-chart" />}
      {other && isSampleData(otherSource) && !isSampleData(source) && <div className="sub" style={{ fontSize: 12, marginTop: 6 }}>{other}: {t("stock.chart.sourceSample", { source: otherSource })}</div>}
      {source && source !== "finnhub" && (
        <div className="sub" style={{ fontSize: 12, marginTop: 6 }}>
          {t(isSampleData(source) ? "stock.chart.sourceSample" : "stock.chart.source", { source })}
        </div>
      )}
    </div>
  );
}
