"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import BookToggle from "@/components/BookToggle";
import CurrencyNote from "@/components/CurrencyNote";
import SymbolSearch from "@/components/SymbolSearch";
import { CheckView } from "@/components/SafetyBits";
import { Account, CheckResult, HoldingRow, Portfolio } from "@/lib/api";
import { BASE_CURRENCY, CURRENCIES, currencyOf } from "@/lib/calc/currency";
import { addAccount, addHolding, getPortfolio, listAccounts, LOCAL_BOOK, removeAccount, removeHolding, updateCash, updateHolding, type HoldingChange } from "@/lib/data/portfolio";
import { date, money, pct, tone } from "@/lib/format";
import { useI18n, type I18n } from "@/lib/i18n";
import { useLocalMode } from "@/lib/localMode";
import { useLoader } from "@/lib/useLoader";
import { useBookMode } from "@/lib/useBookMode";

const accountLabel = (a: Account, t: I18n["t"]) => (a.broker === "paper" ? t("dashboard.portfolio.paperAccount", { name: a.name }) : a.name);

/** Correct a recorded position, in a row under it. */
function HoldingEditor({ holding, onSave, onCancel }: { holding: HoldingRow; onSave: (change: HoldingChange) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [quantity, setQuantity] = useState(String(holding.quantity));
  const [cost, setCost] = useState(String(holding.avg_cost));
  return (
    <form className="row" aria-label={t("edit.holdingTitle", { symbol: holding.symbol })} onSubmit={(e) => { e.preventDefault(); onSave({ quantity: +quantity, avg_cost: +cost }); }}>
      <label className="f">{t("dashboard.portfolio.quantity")}<input required autoFocus type="number" step="any" min="0" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
      <label className="f">{t("currency.costIn", { currency: holding.currency })}<input required type="number" step="any" min="0" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
      <button className="btn primary">{t("common.save")}</button>
      <button type="button" className="btn ghost" onClick={onCancel}>{t("common.cancel")}</button>
    </form>
  );
}

function CashEditor({ account, onSave, onCancel }: { account: Account; onSave: (cash: number) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [cash, setCash] = useState(String(account.cash));
  return (
    <form className="seg" onSubmit={(e) => { e.preventDefault(); onSave(+cash); }}>
      <input required autoFocus type="number" step="any" aria-label={t("common.cash")} style={{ width: 120 }} value={cash} onChange={(e) => setCash(e.target.value)} />
      <button className="btn sm primary">{t("common.save")}</button>
      <button type="button" className="btn sm ghost" onClick={onCancel}>{t("common.cancel")}</button>
    </form>
  );
}

export default function PortfolioPage() {
  const { t, lang, ts } = useI18n();
  const [chosenMode, setMode] = useBookMode();
  const { on: local, ready } = useLocalMode();
  const mode = local ? LOCAL_BOOK : chosenMode;
  const { data: p, reload, error } = useLoader<Portfolio>(ready ? () => getPortfolio(mode, local) : null, `portfolio:${mode}:${local}`, { refreshMs: 60_000 });
  const { data: accounts, reload: reloadAccounts } = useLoader<Account[]>(ready ? () => listAccounts(local) : null, `accounts:${local}`);
  const [err, setErr] = useState<string | null>(null);
  const [lastCheck, setLastCheck] = useState<CheckResult | null>(null);
  const [editing, setEditing] = useState<HoldingRow["id"] | null>(null);
  const [editingCash, setEditingCash] = useState<Account["id"] | null>(null);
  const [acc, setAcc] = useState({ name: "", broker: "manual", currency: BASE_CURRENCY as string, cash: "" });
  const [h, setH] = useState({ account_id: "", symbol: "", quantity: "", avg_cost: "", opened_at: "" });

  const run = async (fn: () => Promise<unknown>) => {
    try { setErr(null); await fn(); await Promise.all([reload(), reloadAccounts()]); } catch (e) { setErr((e as Error).message); }
  };
  const remove = (h: HoldingRow, paper: boolean) => {
    if (confirm(t(paper ? "edit.confirmSell" : "edit.confirmRemove", { symbol: h.symbol }))) void run(() => removeHolding(h.id));
  };

  return (
    <>
      <div className="topbar"><h1>{t("dashboard.portfolio.title")}</h1></div>
      {(err || error) && <div className="err" style={{ marginBottom: 16 }}>{err || error}</div>}
      <CurrencyNote portfolio={p} />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>{t("dashboard.portfolio.positions")}</h2>
          {!local && <BookToggle mode={mode} onChange={setMode} />}
        </div>
        <div className="scroll-x">
          <table className="stack">
            <thead>
              <tr><th>{t("common.symbol")}</th><th>{t("dashboard.portfolio.account")}</th><th className="n">{t("dashboard.portfolio.qty")}</th><th className="n">{t("dashboard.portfolio.avgCost")}</th><th className="n">{t("common.price")}</th><th className="n">{t("common.value")}</th><th className="n">{t("common.pnl")}</th><th>{t("dashboard.portfolio.opened")}</th><th /></tr>
            </thead>
            <tbody>
              {p?.holdings.map((r) => {
                const account = accounts?.find((a) => a.id === r.account_id);
                const paper = account?.broker === "paper";
                return (
                  <Fragment key={r.id}>
                    <tr>
                      <td><Link className="sym" href={`/stock?s=${encodeURIComponent(r.symbol)}`}>{r.symbol}</Link></td>
                      <td className="sub" data-label={t("dashboard.portfolio.account")}>{account?.name}</td>
                      <td className="n" data-label={t("dashboard.portfolio.qty")}>{r.quantity}</td>
                      <td className="n wide" data-label={t("dashboard.portfolio.avgCost")}>{money(r.avg_cost, r.currency)}</td>
                      <td className="n" data-label={t("common.price")}>{money(r.price, r.currency)}</td>
                      <td className="n" data-label={t("common.value")}>{money(r.value)}</td>
                      <td className={`n wide ${tone(r.pnl)}`} data-label={t("common.pnl")}>{money(r.pnl)} <span className="sub">{pct(r.pnl_pct)}</span></td>
                      <td className="sub wide" data-label={t("dashboard.portfolio.opened")}>{date(r.opened_at, lang)}</td>
                      <td className="acts">
                        {account && !paper && <button className="btn sm" aria-expanded={editing === r.id} onClick={() => setEditing(editing === r.id ? null : r.id)}>{t("edit.edit")}</button>}{" "}
                        <button className="btn sm" disabled={!account} onClick={() => remove(r, paper)}>{t("common.remove")}</button>
                      </td>
                    </tr>
                    {editing === r.id && (
                      <tr className="editor">
                        <td colSpan={9}><HoldingEditor holding={r} onCancel={() => setEditing(null)} onSave={(change) => run(async () => { await updateHolding(r.id, change); setEditing(null); })} /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {p && !p.holdings.length && <div className="empty">{t("dashboard.portfolio.noPositions")}</div>}
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>{t("dashboard.portfolio.accounts")}</h2>
          <div className="scroll-x">
            <table>
              <thead><tr><th>{t("dashboard.portfolio.name")}</th><th>{t("dashboard.portfolio.broker")}</th><th className="n">{t("common.cash")}</th><th /></tr></thead>
              <tbody>
                {accounts?.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}</td><td className="sub">{ts(a.broker)}</td><td className="n">
                      {editingCash === a.id
                        ? <CashEditor account={a} onCancel={() => setEditingCash(null)} onSave={(cash) => run(async () => { await updateCash(a, cash); setEditingCash(null); })} />
                        : <button type="button" className="linkbtn" style={{ whiteSpace: "nowrap" }} title={t("edit.cash")} aria-label={`${t("edit.cash")}: ${a.name}`} onClick={() => setEditingCash(a.id)}>{money(a.cash, a.currency)} ✎</button>}
                    </td>
                    <td style={{ textAlign: "end" }}>
                      <button className="btn sm" onClick={() => confirm(t("dashboard.portfolio.confirmDelete", { name: a.name })) && run(() => removeAccount(a.id))}>{t("common.delete")}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form className="row" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); run(async () => { await addAccount({ ...acc, cash: +acc.cash || 0 }); setAcc({ ...acc, name: "", cash: "" }); }); }}>
            <label className="f">{t("dashboard.portfolio.name")}<input required value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} placeholder={t("dashboard.portfolio.namePlaceholder")} /></label>
            <label className="f">{t("dashboard.portfolio.type")}
              <select value={acc.broker === "paper" ? "paper" : "manual"} onChange={(e) => setAcc({ ...acc, broker: e.target.value })}>
                <option value="manual">{t("dashboard.portfolio.typeReal")}</option>
                {!local && <option value="paper">{t("dashboard.portfolio.typePaper")}</option>}
              </select>
            </label>
            <label className="f">{t("currency.label")}
              <select value={acc.currency} onChange={(e) => setAcc({ ...acc, currency: e.target.value })}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="f">{t("common.cash")}<input type="number" step="any" value={acc.cash} onChange={(e) => setAcc({ ...acc, cash: e.target.value })} /></label>
            <button className="btn primary">{t("dashboard.portfolio.addAccount")}</button>
          </form>
          <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>{t("dashboard.portfolio.manualNote")}</div>
        </div>

        <div className="card">
          <h2>{t("dashboard.portfolio.addHolding")}</h2>
          <form className="grid" onSubmit={(e) => { e.preventDefault(); run(async () => {
            const out = await addHolding({
              account_id: local ? h.account_id : +h.account_id, symbol: h.symbol, quantity: +h.quantity, avg_cost: +h.avg_cost,
              ...(h.opened_at ? { opened_at: new Date(h.opened_at).toISOString() } : {}),
            });
            setLastCheck(out.check);
            if (out.checkError) setErr(t("dashboard.portfolio.checkFailed", { error: out.checkError }));
            setH({ ...h, symbol: "", quantity: "", avg_cost: "" });
          }); }}>
            <div className="row">
              <label className="f">{t("dashboard.portfolio.account")}
                <select required value={h.account_id} onChange={(e) => setH({ ...h, account_id: e.target.value })}>
                  <option value="">—</option>
                  {accounts?.map((a) => <option key={a.id} value={a.id}>{accountLabel(a, t)}</option>)}
                </select>
              </label>
              <label className="f">{t("common.symbol")} {h.symbol && <b className="sym" style={{ color: "var(--accent)" }}>{h.symbol}</b>}
                <SymbolSearch placeholder="AAPL" onPick={(s) => setH({ ...h, symbol: s })} />
              </label>
            </div>
            <div className="row">
              <label className="f">{t("dashboard.portfolio.quantity")}<input required type="number" step="any" min="0" value={h.quantity} onChange={(e) => setH({ ...h, quantity: e.target.value })} /></label>
              <label className="f">{t("currency.costIn", { currency: currencyOf(h.symbol) })}<input required type="number" step="any" min="0" value={h.avg_cost} onChange={(e) => setH({ ...h, avg_cost: e.target.value })} /></label>
              <label className="f">{t("dashboard.portfolio.opened")}<input type="date" value={h.opened_at} onChange={(e) => setH({ ...h, opened_at: e.target.value })} /></label>
            </div>
            <button className="btn primary" disabled={!h.symbol || !h.account_id}>{t("dashboard.portfolio.addHolding")}</button>
          </form>
          <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>
            {t("dashboard.portfolio.helpRecord")} {t("dashboard.portfolio.helpPaper")}
          </div>
          {lastCheck && lastCheck.verdict !== "pass" && (
            <div className="card" style={{ marginTop: 10, background: "var(--bg)" }}>
              <div className="sub" style={{ fontSize: 12, marginBottom: 6 }}>{t("dashboard.portfolio.addedNote")}</div>
              <CheckView check={lastCheck} />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
