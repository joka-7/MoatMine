"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { SignOutLink } from "./AuthShell";

type NavLink = readonly [href: string, label: MessageKey];

const LINKS: readonly NavLink[] = [
  ["/", "nav.dashboard"],
  ["/portfolio", "nav.portfolio"],
  ["/watchlist", "nav.watchlist"],
  ["/risk", "nav.risk"],
  ["/plans", "nav.plans"],
  ["/targets", "nav.targets"],
  ["/agent", "nav.agent"],
  ["/learn", "nav.learn"],
];

const ACCOUNT_LINKS: readonly NavLink[] = [
  ["/risk-profile", "nav.riskProfile"],
  ["/settings", "nav.settings"],
];

// Phones get a bottom bar with the pages people open most; everything else sits under "More".
const TAB_HREFS: readonly string[] = ["/", "/portfolio", "/watchlist", "/risk"];
const TABS = LINKS.filter(([href]) => TAB_HREFS.includes(href));
const MORE_LINKS = [...LINKS, ...ACCOUNT_LINKS].filter(([href]) => !TAB_HREFS.includes(href));

const current = (path: string, href: string) => (path === href ? "page" : undefined);

export default function Nav() {
  const { t } = useI18n();
  const path = usePathname().replace(/\/$/, "") || "/";
  const cls = (href: string) => `navlink${path === href ? " active" : ""}`;
  return (
    <>
      <nav className="side" aria-label={t("nav.label")}>
        <div className="brand"><i /> MoatMine</div>
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className={cls(href)} aria-current={current(path, href)}>{t(label)}</Link>
        ))}
        <div className="grow" />
        {ACCOUNT_LINKS.map(([href, label]) => (
          <Link key={href} href={href} className={cls(href)} aria-current={current(path, href)}>{t(label)}</Link>
        ))}
        <SignOutLink />
      </nav>
      <TabBar path={path} />
    </>
  );
}

/** Bottom navigation for narrow screens; globals.css shows it below 900px instead of the side menu. */
function TabBar({ path }: { path: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const moreActive = MORE_LINKS.some(([href]) => href === path);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => setOpen(false);
  return (
    <nav className="tabbar" aria-label={t("nav.label")}>
      {open && (
        <>
          <div className="tabbar-scrim" onClick={close} />
          <div className="tabbar-more" id="tabbar-more">
            {MORE_LINKS.map(([href, label]) => (
              <Link key={href} href={href} className={`navlink${path === href ? " active" : ""}`} aria-current={current(path, href)} onClick={close}>
                {t(label)}
              </Link>
            ))}
            <SignOutLink />
          </div>
        </>
      )}
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} className={`tab${path === href ? " active" : ""}`} aria-current={current(path, href)} onClick={close}>
          {t(label)}
        </Link>
      ))}
      <button
        type="button"
        className={`tab${moreActive || open ? " active" : ""}`}
        aria-expanded={open}
        aria-controls="tabbar-more"
        onClick={() => setOpen((o) => !o)}
      >
        {t("nav.more")}
      </button>
    </nav>
  );
}
