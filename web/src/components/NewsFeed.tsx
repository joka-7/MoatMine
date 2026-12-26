"use client";

import Link from "next/link";
import { useState } from "react";
import { FeedItem } from "@/lib/api";
import { date } from "@/lib/format";
import { webUrl } from "@/lib/safeUrl";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { newsFeed } from "@/lib/data/news";
import { useLocalMode } from "@/lib/localMode";
import { useLoader } from "@/lib/useLoader";

const SCOPES: readonly (readonly ["all" | "held" | "watched", MessageKey])[] = [
  ["all", "dashboard.news.all"],
  ["held", "dashboard.news.held"],
  ["watched", "dashboard.news.watched"],
];

const SHOWN = 6; // the dashboard shows the latest few; the News page has them all

export default function NewsFeed() {
  const { t, lang } = useI18n();
  const [days, setDays] = useState(7);
  const [scope, setScope] = useState<"all" | "held" | "watched">("all");
  const { on: local, ready } = useLocalMode();
  const { data, error } = useLoader<FeedItem[]>(ready ? () => newsFeed(days, local) : null, `news:${days}:${local}`, { refreshMs: 10 * 60_000 });
  const items = (data ?? []).filter((n) => scope === "all" || (scope === "held" ? n.held : !n.held));

  return (
    <div className="card news">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
        <h2 style={{ margin: 0 }}>{t("dashboard.news.title")}</h2>
        <div className="seg" style={{ flex: "0 1 auto" }}>
          {SCOPES.map(([s, label]) => (
            <button key={s} className={`btn sm ${scope === s ? "on" : ""}`} onClick={() => setScope(s)}>
              {t(label)}
            </button>
          ))}
          <select value={days} onChange={(e) => setDays(+e.target.value)} style={{ width: 70 }}>
            {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{t("dashboard.news.days", { n: d })}</option>)}
          </select>
        </div>
      </div>
      <ul>
        {items.slice(0, SHOWN).map((n) => (
          <li key={`${n.symbol}|${n.url || n.headline}`} style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
            <Link href={`/stock?s=${n.symbol}&tab=news`} className="sym" style={{ minWidth: 56, color: n.held ? "var(--accent)" : "var(--muted)" }}>{n.symbol}</Link>
            <a href={webUrl(n.url)} target="_blank" rel="noreferrer" style={{ flex: 1 }}>
              <div className="h">{n.headline}</div>
              <div className="sub" style={{ fontSize: 12 }}>{n.source} · {date(n.datetime, lang)}</div>
            </a>
          </li>
        ))}
      </ul>
      {error && <div className="err">{t("news.failed", { error })}</div>}
      {items.length > SHOWN && <Link href="/news" className="btn" style={{ display: "inline-block", marginTop: 12 }}>{t("news.pageTitle")} →</Link>}
      {data && !items.length && <div className="empty">{t("dashboard.news.empty")}</div>}
    </div>
  );
}
