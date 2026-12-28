"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import type { WatchList } from "@/lib/api";
import { MAX_SYMBOLS, withSymbols } from "@/lib/strategy/form";
import StockScreener from "./StockScreener";
import SymbolSearch from "./SymbolSearch";

/** Chooses the stocks a strategy may buy: from a watch list, the whole watchlist, the screener or by name. */
export default function StrategyStocks({ symbols, lists, watched, onChange }: {
  symbols: readonly string[];
  lists: readonly WatchList[];
  watched: readonly string[];
  onChange: (symbols: string[]) => void;
}) {
  const { t } = useI18n();
  const [screening, setScreening] = useState(false);
  const add = (more: readonly string[]) => onChange(withSymbols(symbols, more));
  const sources = [{ id: "all", name: t("strategy.stocks.watchlist"), symbols: watched }, ...lists].filter((l) => l.symbols.length > 0);
  return (
    <>
      <p className="sub" style={{ marginTop: 0 }}>{t("strategy.stocks.why", { max: MAX_SYMBOLS })}</p>
      <div className="seg">
        {sources.map((l) => <button key={l.id} type="button" className="btn sm" onClick={() => add(l.symbols)}>+ {l.name} ({l.symbols.length})</button>)}
        <button type="button" className={`btn sm ${screening ? "on" : ""}`} aria-expanded={screening} onClick={() => setScreening(!screening)}>{t("strategy.stocks.screener")}</button>
      </div>
      <div style={{ maxWidth: 420, margin: "12px 0" }}>
        <SymbolSearch placeholder={t("strategy.stocks.search")} onPick={(s) => add([s])} />
      </div>
      {screening && <StockScreener watched={new Set(symbols)} onUse={add} />}
      {symbols.length === 0
        ? <div className="empty">{t("strategy.stocks.none")}</div>
        : (
          <div className="seg" role="group" aria-label={t("strategy.stocks.chosenTitle")}>
            {symbols.map((s) => (
              <button key={s} type="button" className="btn sm" aria-label={t("strategy.stocks.remove", { symbol: s })} onClick={() => onChange(symbols.filter((x) => x !== s))}>
                <span className="sym">{s}</span> ×
              </button>
            ))}
            <button type="button" className="btn sm ghost" onClick={() => onChange([])}>{t("strategy.stocks.clear")}</button>
          </div>
        )}
      {symbols.length >= MAX_SYMBOLS && <div className="hint">{t("strategy.stocks.full", { max: MAX_SYMBOLS })}</div>}
    </>
  );
}
