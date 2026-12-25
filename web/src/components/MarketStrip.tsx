"use client";

import Link from "next/link";
import type { Quote } from "@/lib/api";
import { money, pct, tone } from "@/lib/format";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { useApi } from "@/lib/useApi";

// index funds, not the indices themselves: the free data plan has no index quotes
const MARKETS: readonly (readonly [symbol: string, label: MessageKey])[] = [
  ["SPY", "market.sp500"], ["QQQ", "market.nasdaq"], ["DIA", "market.dow"],
  ["IWM", "market.small"], ["EIS", "market.israel"], ["GLD", "market.gold"],
];

function Market({ symbol, label }: { symbol: string; label: MessageKey }) {
  const { t } = useI18n();
  const { data: q } = useApi<Quote>(`/stocks/${symbol}/quote`, { refreshMs: 2 * 60_000 });
  return (
    <Link href={`/stock?s=${symbol}`} className="market">
      <span className="sub">{t(label)}</span>
      <b className={`num ${tone(q?.change_pct)}`}>{pct(q?.change_pct)}</b>
      <span className="sub num">{symbol} {money(q?.price)}</span>
    </Link>
  );
}

export default function MarketStrip() {
  const { t } = useI18n();
  return (
    <section className="card" aria-label={t("market.title")}>
      <h2>{t("market.title")}</h2>
      <div className="markets">{MARKETS.map(([symbol, label]) => <Market key={symbol} symbol={symbol} label={label} />)}</div>
      <div className="hint">{t("market.note")} <Link href="/markets" style={{ color: "var(--accent)" }}>{t("market.more")}</Link></div>
    </section>
  );
}
