"use client";

import { useMemo, useRef, useState } from "react";
import AreaChart, { type AreaPoint } from "@/components/AreaChart";
import type { Quote } from "@/lib/api";
import { loadBars } from "@/lib/chartData";
import { isSampleData } from "@/lib/dataSource";
import { date, money, num, pct, tone } from "@/lib/format";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { FOREIGN, INDICES, lastChangePct, shekelRates, type FxHistory } from "@/lib/markets";
import { useApi } from "@/lib/useApi";
import { useLoader } from "@/lib/useLoader";

const SPANS = [
  { days: 30, resolution: "D", label: "dashboard.chart.1m" },
  { days: 90, resolution: "D", label: "dashboard.chart.3m" },
  { days: 365, resolution: "D", label: "dashboard.chart.1y" },
  { days: 1825, resolution: "W", label: "markets.5y" },
] as const satisfies readonly { days: number; resolution: string; label: MessageKey }[];
/** The bank's history file covers 90 days. */
const FX_DAYS = 90;
const RATE_DECIMALS = 4;

type Selected = { readonly kind: "index" | "currency"; readonly id: string; readonly label: MessageKey };

function Tile({ label, value, change, on, onPick }: { label: string; value: string; change: number | null | undefined; on: boolean; onPick: () => void }) {
  return (
    <button type="button" className={`market${on ? " on" : ""}`} aria-pressed={on} onClick={onPick}>
      <span className="sub">{label}</span>
      <b className="num">{value}</b>
      <span className={`num ${tone(change)}`}>{pct(change)}</span>
    </button>
  );
}

function IndexTile({ symbol, label, on, onPick }: { symbol: string; label: string; on: boolean; onPick: () => void }) {
  const { t } = useI18n();
  const { data: q, error } = useApi<Quote>(`/stocks/${encodeURIComponent(symbol)}/quote`, { refreshMs: 2 * 60_000 });
  return <Tile label={label} value={!q && error ? t("markets.unavailable") : num(q?.price)} change={q?.change_pct} on={on} onPick={onPick} />;
}

function SpanPicker({ spans, days, onPick }: { spans: readonly (typeof SPANS)[number][]; days: number; onPick: (days: number) => void }) {
  const { t } = useI18n();
  return (
    <div className="seg">
      {spans.map((s) => <button key={s.days} type="button" className={`btn sm ${s.days === days ? "on" : ""}`} onClick={() => onPick(s.days)}>{t(s.label)}</button>)}
    </div>
  );
}

function IndexChart({ symbol, days }: { symbol: string; days: number }) {
  const { t } = useI18n();
  const resolution = SPANS.find((s) => s.days === days)?.resolution ?? "D";
  const { data, error } = useLoader(() => loadBars(symbol, resolution, days), `index:${symbol}:${days}`);
  const points = useMemo(() => data?.bars.map((b): AreaPoint => ({ t: b.t, value: b.c })) ?? [], [data]);
  if (error) return <div className="err">{error}</div>;
  if (!data) return <div className="empty">{t("common.loading")}</div>;
  if (!points.length) return <div className="empty">{t("markets.noHistory")}</div>;
  return (
    <>
      <AreaChart points={points} />
      <div className="sub" style={{ fontSize: 12 }}>{t(isSampleData(data.source) ? "stock.chart.sourceSample" : "stock.chart.source", { source: data.source })}</div>
    </>
  );
}

function CurrencyChart({ history, currency, days }: { history: FxHistory; currency: string; days: number }) {
  const { t } = useI18n();
  const points = useMemo(() => {
    const all = shekelRates(history, currency);
    const last = all.at(-1);
    return last ? all.filter((p) => p.t >= last.t - days * 86_400) : [];
  }, [history, currency, days]);
  return points.length ? <AreaChart points={points} decimals={RATE_DECIMALS} /> : <div className="empty">{t("markets.noHistory")}</div>;
}

export default function MarketsPage() {
  const { t, lang } = useI18n();
  const { data: fx, error: fxError } = useApi<FxHistory>("/fx/history", { refreshMs: 60 * 60_000 });
  const [selected, setSelected] = useState<Selected>({ kind: "currency", id: "USD", label: "markets.usd" });
  const [days, setDays] = useState<number>(FX_DAYS);
  const chart = useRef<HTMLElement>(null);
  const pick = (next: Selected) => {
    setSelected(next);
    chart.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); // on a phone the chart is below the tiles
  };
  const isCurrency = selected.kind === "currency";
  const spans = isCurrency ? SPANS.filter((s) => s.days <= FX_DAYS) : SPANS;
  const shownDays = isCurrency ? Math.min(days, FX_DAYS) : days;
  const updated = fx?.days.at(-1)?.as_of;

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{t("markets.title")}</h1>
          <div className="sub">{t("markets.intro")}</div>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 16 }} aria-label={t("markets.currencies")}>
        <h2>{t("markets.currencies")}</h2>
        {fxError && <div className="err" style={{ marginBottom: 8 }}>{fxError}</div>}
        <div className="markets">
          {FOREIGN.map(([id, label]) => {
            const points = fx ? shekelRates(fx, id) : [];
            const rate = points.at(-1)?.value;
            return <Tile key={id} label={t(label)} value={money(rate, "ILS", RATE_DECIMALS)} change={lastChangePct(points)} on={selected.id === id} onPick={() => pick({ kind: "currency", id, label })} />;
          })}
        </div>
        {fx && updated && <div className="hint">{t(isSampleData(fx.source) ? "markets.fxSample" : "markets.fxSource", { date: date(updated, lang) })}</div>}
      </section>

      <section className="card" style={{ marginBottom: 16 }} aria-label={t("markets.indices")}>
        <h2>{t("markets.indices")}</h2>
        <div className="markets">
          {INDICES.map(([id, label]) => <IndexTile key={id} symbol={id} label={t(label)} on={selected.id === id} onPick={() => pick({ kind: "index", id, label })} />)}
        </div>
        <div className="hint">{t("markets.indexNote")}</div>
      </section>

      <section ref={chart} className="card" style={{ scrollMarginBottom: 80 }} aria-label={t("markets.chart")}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>{t(selected.label)}</h2>
          <SpanPicker spans={spans} days={shownDays} onPick={setDays} />
        </div>
        {isCurrency
          ? fx && <CurrencyChart history={fx} currency={selected.id} days={shownDays} />
          : <IndexChart symbol={selected.id} days={shownDays} />}
      </section>
    </>
  );
}
