"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import CompareChart, { compareColors } from "@/components/CompareChart";
import SymbolSearch from "@/components/SymbolSearch";
import { api, type Quote, type Ratios, type SafetyReport, type Valuation } from "@/lib/api";
import { bestColumns, MAX_COMPARED, parseSymbols, ROWS, type StockFacts } from "@/lib/compare";
import { useI18n } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { useLoader } from "@/lib/useLoader";

const NO_FACTS: StockFacts = { quote: null, safety: null, valuation: null, ratios: null };

/** One failed source leaves a dash in its rows, not an empty page; when all fail there is nothing to show. */
async function factsOf(symbol: string): Promise<StockFacts> {
  const base = `/stocks/${encodeURIComponent(symbol)}`;
  const [quote, safety, valuation, ratios] = await Promise.allSettled([
    api<Quote>(`${base}/quote`), api<SafetyReport>(`${base}/safety`), api<Valuation>(`${base}/valuation`), api<Ratios>(`${base}/ratios`),
  ]);
  if (quote.status === "rejected" && safety.status === "rejected" && valuation.status === "rejected" && ratios.status === "rejected") throw quote.reason;
  const value = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
  return { quote: value(quote), safety: value(safety), valuation: value(valuation), ratios: value(ratios) };
}

function Comparison({ symbols, onRemove }: { symbols: readonly string[]; onRemove: (symbol: string) => void }) {
  const { t } = useI18n();
  const colors = compareColors(useTheme().theme);
  const { data, error } = useLoader(() => Promise.all(symbols.map(async (s) => [s, await factsOf(s)] as const)), symbols.join(","));
  const facts = new Map(data);
  return (
    <div className="card">
      {error && <div className="err">{t("common.apiUnreachable", { error })}</div>}
      <div className="scroll-x">
        <table className="compare">
          <thead>
            <tr>
              <th />
              {symbols.map((s, i) => (
                <th key={s} className="n">
                  <Link href={`/stock?s=${encodeURIComponent(s)}`} className="sym" style={{ color: colors[i] }}>{s}</Link>{" "}
                  <button type="button" className="linkbtn" aria-label={t("compare.remove", { symbol: s })} onClick={() => onRemove(s)}>×</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(({ label, value, show, better }) => {
              const values = symbols.map((s) => value(facts.get(s) ?? NO_FACTS));
              const best = bestColumns(values, better);
              return (
                <tr key={label}>
                  <th scope="row">{t(label)}</th>
                  {symbols.map((s, i) => <td key={s} className={`n ${best.has(i) ? "best" : ""}`}>{data ? show(values[i], s) : "…"}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="hint">{t("common.notAdvice")}</div>
    </div>
  );
}

function Compare() {
  const { t } = useI18n();
  const router = useRouter();
  const symbols = parseSymbols(useSearchParams().get("s"));
  const show = (next: readonly string[]) => router.replace(next.length ? `/compare?s=${encodeURIComponent(next.join(","))}` : "/compare");
  return (
    <>
      <div className="row" style={{ marginBottom: 16 }}>
        {symbols.length < MAX_COMPARED && <SymbolSearch placeholder={t("compare.add")} onPick={(s) => show(parseSymbols([...symbols, s].join(",")))} />}
        {symbols.length > 1 && <Link className="btn" href={`/agent?q=${encodeURIComponent(t("compare.askAiPrompt", { symbols: symbols.join(", ") }))}`}>{t("compare.askAi")}</Link>}
      </div>
      {!symbols.length ? <div className="card empty">{t("compare.empty")}</div> : (
        <div className="grid">
          <CompareChart symbols={symbols} />
          <Comparison symbols={symbols} onRemove={(gone) => show(symbols.filter((s) => s !== gone))} />
        </div>
      )}
    </>
  );
}

export default function ComparePage() {
  const { t } = useI18n();
  return (
    <>
      <div className="topbar">
        <div>
          <h1>{t("compare.title")}</h1>
          <div className="sub">{t("compare.intro", { max: MAX_COMPARED })}</div>
        </div>
      </div>
      <Suspense fallback={<div className="empty">{t("common.loading")}</div>}><Compare /></Suspense>
    </>
  );
}
