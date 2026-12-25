"use client";

import Link from "next/link";
import { useState } from "react";
import type { FeedItem } from "@/lib/api";
import { newsFeed } from "@/lib/data/news";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useLocalMode } from "@/lib/localMode";
import { webUrl } from "@/lib/safeUrl";
import { useLoader } from "@/lib/useLoader";

const SPANS = [1, 3, 7, 14, 30] as const;
const MAX_SUMMARY = 260;

function matches(n: FeedItem, symbol: string | null, query: string): boolean {
  const q = query.trim().toLowerCase();
  return (!symbol || n.symbol === symbol) && (!q || `${n.symbol} ${n.headline} ${n.summary}`.toLowerCase().includes(q));
}

function Story({ story: n }: { story: FeedItem }) {
  const { t, lang } = useI18n();
  const image = webUrl(n.image);
  const url = webUrl(n.url);
  const prompt = t("news.askAiPrompt", { symbol: n.symbol, headline: n.headline });
  return (
    <li className="card story">
      {/* remote news thumbnails: next/image can't optimise them in the static export */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image && <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      <div dir="auto" className="story-text">
        {url ? <a href={url} target="_blank" rel="noreferrer" className="h">{n.headline}</a> : <span className="h">{n.headline}</span>}
        {n.summary && <p className="sub">{n.summary.length > MAX_SUMMARY ? `${n.summary.slice(0, MAX_SUMMARY)}…` : n.summary}</p>}
      </div>
      <footer>
        <Link href={`/stock?s=${encodeURIComponent(n.symbol)}&tab=news`} className="sym" style={{ color: n.held ? "var(--accent)" : undefined }}>{n.symbol}</Link>
        <span className="sub">{n.source} · {date(n.datetime, lang)}</span>
        <Link href={`/agent?q=${encodeURIComponent(prompt)}`} className="btn sm">{t("news.askAi")}</Link>
      </footer>
    </li>
  );
}

export default function NewsPage() {
  const { t } = useI18n();
  const { on: local, ready } = useLocalMode();
  const [days, setDays] = useState<number>(7);
  const [symbol, setSymbol] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { data, error } = useLoader<FeedItem[]>(ready ? () => newsFeed(days, local) : null, `news:${days}:${local}`, { refreshMs: 10 * 60_000 });
  const symbols = [...new Set(data?.map((n) => n.symbol))].sort();
  const shown = data?.filter((n) => matches(n, symbol, query)) ?? [];

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{t("news.pageTitle")}</h1>
          <div className="sub">{t("news.pageIntro")}</div>
        </div>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("news.search")} aria-label={t("news.search")} />
        <div className="seg" style={{ flex: "0 1 auto" }}>
          {SPANS.map((d) => <button key={d} type="button" className={`btn sm ${d === days ? "on" : ""}`} aria-pressed={d === days} onClick={() => setDays(d)}>{t("dashboard.news.days", { n: d })}</button>)}
        </div>
      </div>
      {symbols.length > 1 && (
        <div className="tabs">
          <button type="button" className={`btn sm ${symbol === null ? "on" : ""}`} aria-pressed={symbol === null} onClick={() => setSymbol(null)}>{t("news.allStocks")}</button>
          {symbols.map((s) => <button key={s} type="button" className={`btn sm ${s === symbol ? "on" : ""}`} aria-pressed={s === symbol} onClick={() => setSymbol(s === symbol ? null : s)}>{s}</button>)}
        </div>
      )}
      {error && <div className="err">{t("news.failed", { error })}</div>}
      {!data && !error && <div className="empty">{t("common.loading")}</div>}
      <ul className="stories">{shown.map((n) => <Story key={`${n.symbol}|${n.url || n.headline}`} story={n} />)}</ul>
      {data && !shown.length && <div className="empty">{t(data.length ? "news.noMatch" : "dashboard.news.empty")}</div>}
    </>
  );
}
