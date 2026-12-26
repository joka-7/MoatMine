"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/lib/api";
import { listAlerts, markAllRead } from "@/lib/data/alerts";
import { date } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useLocalMode } from "@/lib/localMode";
import { useLoader } from "@/lib/useLoader";
import Icon from "./Icon";
import { ALERTS_CHANGED } from "./LocalAlertsRunner";

export default function AlertsBell() {
  const { t, lang, ts } = useI18n();
  const { on: local, ready } = useLocalMode();
  const { data, reload } = useLoader<Alert[]>(ready ? () => listAlerts(local) : null, `alerts:${local}`, { refreshMs: 5 * 60_000 });
  useEffect(() => {
    window.addEventListener(ALERTS_CHANGED, reload);
    return () => window.removeEventListener(ALERTS_CHANGED, reload);
  }, [reload]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const unread = data?.filter((a) => !a.read).length ?? 0;
  return (
    <div className="bell">
      <button className="btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={t("dashboard.alerts.title")}>
        <Icon name="bell" /> {unread > 0 && <span className="dot">{unread}</span>}
      </button>
      {open && <div className="pop-scrim" onClick={() => setOpen(false)} />}
      {open && (
        <div className="card pop">
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>{t("dashboard.alerts.title")}</h2>
            <button className="btn sm" style={{ flex: "0 1 auto" }} onClick={async () => { await markAllRead(); reload(); }}>
              {t("dashboard.alerts.markAllRead")}
            </button>
          </div>
          {!data?.length && <div className="empty">{t("dashboard.alerts.empty")}</div>}
          {data?.map((a) => (
            <div key={a.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)", opacity: a.read ? 0.55 : 1 }}>
              {a.symbol
                ? <Link href={`/stock?s=${encodeURIComponent(a.symbol)}`} onClick={() => setOpen(false)}>{ts(a.message)}</Link>
                : <div>{ts(a.message)}</div>}
              <div className="sub" style={{ fontSize: 11 }}>{a.source} · {date(a.created_at, lang)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
