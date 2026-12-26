"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import StockScreener from "@/components/StockScreener";
import SymbolSearch from "@/components/SymbolSearch";
import { WatchRow } from "@/lib/api";
import { addWatch, listWatch, removeWatch, updateWatch, type WatchInput } from "@/lib/data/watchlist";
import { currencyOf } from "@/lib/calc/currency";
import { money, pct, tone } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useLoader } from "@/lib/useLoader";
import { useLocalMode } from "@/lib/localMode";

const orNull = (s: string) => (s === "" ? null : +s);

/** Change a stock's note and price alerts, in a row under it. */
function WatchEditor({ row, onSave, onCancel }: { row: WatchRow; onSave: (input: WatchInput) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [note, setNote] = useState(row.note);
  const [above, setAbove] = useState(row.alert_above?.toString() ?? "");
  const [below, setBelow] = useState(row.alert_below?.toString() ?? "");
  return (
    <form className="row" aria-label={t("edit.watchTitle", { symbol: row.symbol })} onSubmit={(e) => { e.preventDefault(); onSave({ symbol: row.symbol, note, alert_above: orNull(above), alert_below: orNull(below) }); }}>
      <label className="f">{t("dashboard.watch.alertAbove")}<input autoFocus type="number" step="any" min="0" value={above} onChange={(e) => setAbove(e.target.value)} /></label>
      <label className="f">{t("dashboard.watch.alertBelow")}<input type="number" step="any" min="0" value={below} onChange={(e) => setBelow(e.target.value)} /></label>
      <label className="f">{t("dashboard.watch.note")}<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn primary">{t("common.save")}</button>
      <button type="button" className="btn ghost" onClick={onCancel}>{t("common.cancel")}</button>
    </form>
  );
}

export default function WatchlistPage() {
  const { t } = useI18n();
  const { on: local, ready } = useLocalMode();
  const { data, error, reload } = useLoader<WatchRow[]>(ready ? () => listWatch(local) : null, `watchlist:${local}`, { refreshMs: 60_000 });
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<WatchRow["id"] | null>(null);
  const [form, setForm] = useState({ symbol: "", note: "", alert_above: "", alert_below: "" });

  const run = async (fn: () => Promise<unknown>) => {
    try { setErr(null); await fn(); await reload(); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <div className="topbar"><h1>{t("dashboard.watch.title")}</h1></div>
      {(err || error) && <div className="err" style={{ marginBottom: 16 }}>{err || error}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="scroll-x">
          <table className="stack">
            <thead><tr><th>{t("common.symbol")}</th><th className="n">{t("common.price")}</th><th className="n">{t("common.day")}</th><th className="n">{t("dashboard.watch.above")}</th><th className="n">{t("dashboard.watch.below")}</th><th>{t("dashboard.watch.note")}</th><th /></tr></thead>
            <tbody>
              {data?.map((w) => {
                const hit = w.quote && ((w.alert_above != null && w.quote.price >= w.alert_above) || (w.alert_below != null && w.quote.price <= w.alert_below));
                return (
                  <Fragment key={w.id}>
                    <tr>
                      <td><Link className="sym" href={`/stock?s=${encodeURIComponent(w.symbol)}`}>{w.symbol}</Link> {hit && <span className="chip above_max">{t("dashboard.watch.triggered")}</span>}</td>
                      <td className="n" data-label={t("common.price")}>{money(w.quote?.price, currencyOf(w.symbol))}</td>
                      <td className={`n ${tone(w.quote?.change_pct)}`} data-label={t("common.day")}>{pct(w.quote?.change_pct)}</td>
                      <td className="n" data-label={t("dashboard.watch.above")}>{w.alert_above ?? "—"}</td>
                      <td className="n" data-label={t("dashboard.watch.below")}>{w.alert_below ?? "—"}</td>
                      <td className="sub wide" data-label={t("dashboard.watch.note")}>{w.note}</td>
                      <td className="acts">
                        <button className="btn sm" aria-expanded={editing === w.id} onClick={() => setEditing(editing === w.id ? null : w.id)}>{t("edit.edit")}</button>{" "}
                        <button className="btn sm" onClick={() => { if (confirm(t("edit.confirmUnwatch", { symbol: w.symbol }))) void run(() => removeWatch(w.id)); }}>{t("common.remove")}</button>
                      </td>
                    </tr>
                    {editing === w.id && (
                      <tr className="editor">
                        <td colSpan={7}><WatchEditor row={w} onCancel={() => setEditing(null)} onSave={(input) => run(async () => { await updateWatch(w.id, input); setEditing(null); })} /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && !data.length && <div className="empty">{t("dashboard.watch.empty")}</div>}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2>{t("dashboard.watch.add")}</h2>
        <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => {
          await addWatch({ symbol: form.symbol, note: form.note, alert_above: orNull(form.alert_above), alert_below: orNull(form.alert_below) });
          setForm({ symbol: "", note: "", alert_above: "", alert_below: "" });
        }); }}>
          <label className="f">{t("common.symbol")} {form.symbol && <b className="sym" style={{ color: "var(--accent)" }}>{form.symbol}</b>}
            <SymbolSearch placeholder="TSLA" onPick={(s) => setForm({ ...form, symbol: s })} />
          </label>
          <label className="f">{t("dashboard.watch.why")}<input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder={t("dashboard.watch.whyPlaceholder")} /></label>
          <label className="f">{t("dashboard.watch.alertAbove")}<input type="number" step="any" value={form.alert_above} onChange={(e) => setForm({ ...form, alert_above: e.target.value })} /></label>
          <label className="f">{t("dashboard.watch.alertBelow")}<input type="number" step="any" value={form.alert_below} onChange={(e) => setForm({ ...form, alert_below: e.target.value })} /></label>
          <button className="btn primary" disabled={!form.symbol}>{t("common.add")}</button>
        </form>
      </div>

      <StockScreener watched={new Set(data?.map((w) => w.symbol) ?? [])} onAdded={() => void reload()} />
    </>
  );
}
