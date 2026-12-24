"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

interface Hit {
  readonly symbol: string;
  readonly name: string;
}

const MAX_HITS = 8;
const typing = (el: Element | null) => el instanceof HTMLElement && (/^(input|textarea|select)$/i.test(el.tagName) || el.isContentEditable);

/** Find a stock by name or symbol. Opens its page, or hands it to `onPick`. `shortcut` makes "/" jump here. */
export default function SymbolSearch({ onPick, placeholder, shortcut = false }: { onPick?: (s: string) => void; placeholder?: string; shortcut?: boolean }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<readonly Hit[]>([]);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const router = useRouter();

  useEffect(() => {
    setActive(-1);
    if (!q.trim()) return setHits([]);
    let current = true; // a slow answer to an older query must not replace the newer one
    const timer = setTimeout(() => {
      api<Hit[]>(`/stocks/search?q=${encodeURIComponent(q.trim())}`)
        .then((found) => { if (current) setHits(found.slice(0, MAX_HITS)); })
        .catch(() => { if (current) setHits([]); }); // Enter still opens what was typed
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [q]);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || typing(document.activeElement)) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  const close = () => { setQ(""); setHits([]); };
  const pick = (symbol: string) => {
    close();
    if (onPick) onPick(symbol);
    else router.push(`/stock?s=${encodeURIComponent(symbol)}`);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault(); // inside a form this must choose a stock, not submit
      const chosen = hits[active]?.symbol ?? q.trim().toUpperCase();
      if (chosen) pick(chosen);
    } else if (e.key === "Escape") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!hits.length) return;
      e.preventDefault();
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : i < 0 ? 0 : -1) + hits.length) % hits.length);
    }
  };

  return (
    <div className="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHits([]); }}>
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label={placeholder ?? t("dashboard.search.placeholder")}
        aria-expanded={hits.length > 0}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={q}
        placeholder={placeholder ?? t("dashboard.search.placeholder")}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {hits.length > 0 && (
        <div className="card search-hits" role="listbox" id={listId}>
          {hits.map((h, i) => (
            <button key={h.symbol} id={`${listId}-${i}`} type="button" role="option" aria-selected={i === active} tabIndex={-1} className={`search-hit${i === active ? " active" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(h.symbol)}>
              <span className="sym">{h.symbol}</span>
              <span className="sub" dir="auto">{h.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
