"use client";

import Link from "next/link";
import type { Analysts, Portfolio, Quote, Ratios, RiskProfile, SafetyReport, Valuation } from "@/lib/api";
import { decisionPoints, type PointTab, type PointTone } from "@/lib/decision";
import { useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/useApi";

const MARK: Record<PointTone, string> = { good: "✓", watch: "!", bad: "✗" };

interface DecisionCardProps {
  readonly symbol: string;
  readonly quote: Quote | null;
  readonly profile: RiskProfile | null;
  readonly portfolio: Portfolio | null;
  readonly onOpen: (tab: PointTab) => void;
}

/** The stock's other tabs boiled down to a few lines against the user's own rules. */
export default function DecisionCard({ symbol, quote, profile, portfolio, onOpen }: DecisionCardProps) {
  const { t } = useI18n();
  const base = `/stocks/${encodeURIComponent(symbol)}`;
  const safety = useApi<SafetyReport>(`${base}/safety`);
  const valuation = useApi<Valuation>(`${base}/valuation`);
  const analysts = useApi<Analysts>(`${base}/analysts`);
  const ratios = useApi<Ratios>(`${base}/ratios`);
  const sources = [safety, valuation, analysts, ratios];
  const loading = sources.some((s) => !s.data && !s.error);
  const points = decisionPoints({
    symbol, profile, portfolio, price: quote?.price ?? null,
    safety: safety.data, valuation: valuation.data, analysts: analysts.data, ratios: ratios.data,
  });

  return (
    <section className="card" aria-label={t("decide.title")}>
      <h2>{t("decide.title")}</h2>
      <ul className="points">
        {points.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onOpen(p.tab)}>
              <span className={`mark ${p.tone}`} role="img" aria-label={t(`decide.tone.${p.tone}`)}>{MARK[p.tone]}</span>
              <span>{t(p.text, p.vars)}</span>
            </button>
          </li>
        ))}
      </ul>
      {loading && <div className="sub">{t("decide.loading")}</div>}
      {!loading && !points.length && <div className="empty">{t("decide.none")}</div>}
      {sources.some((s) => s.error) && <div className="sub">{t("decide.partial")}</div>}
      <div className="seg" style={{ marginTop: 12 }}>
        <button type="button" className="btn primary" onClick={() => onOpen("safety")}>{t("decide.checkBuy")}</button>
        <Link className="btn" href={`/stock?s=${encodeURIComponent(symbol)}&tab=ai&q=${encodeURIComponent(t("decide.askAiPrompt", { symbol }))}`}>{t("decide.askAi")}</Link>
        <Link className="btn" href={`/compare?s=${encodeURIComponent(symbol)}`}>{t("compare.action")}</Link>
      </div>
      <div className="hint" style={{ marginTop: 8 }}>{t("decide.note")}</div>
    </section>
  );
}
