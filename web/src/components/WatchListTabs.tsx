"use client";

import { useState } from "react";
import WatchListNameForm from "./WatchListNameForm";
import type { WatchList } from "@/lib/api";
import { createWatchList, removeWatchList, renameWatchList } from "@/lib/data/watchLists";
import { useI18n } from "@/lib/i18n";

/** The tabs over the watchlist: everything, then each of the user's lists, with creating, renaming and deleting them. */
export default function WatchListTabs({ lists, total, active, onSelect, onChanged }: {
  lists: readonly WatchList[];
  total: number;
  active: WatchList | null;
  onSelect: (id: WatchList["id"] | null) => void;
  onChanged: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState<"new" | "rename" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const select = (id: WatchList["id"] | null) => { setForm(null); onSelect(id); };
  const create = async (name: string) => {
    const id = await createWatchList(name);
    await onChanged();
    select(id);
  };
  const rename = async (list: WatchList, name: string) => {
    await renameWatchList(list.id, name);
    await onChanged();
    setForm(null);
  };
  const remove = async (list: WatchList) => {
    if (!confirm(t("lists.confirmDelete", { name: list.name }))) return;
    try {
      setError(null);
      await removeWatchList(list.id);
      select(null);
    } catch (e) {
      setError((e as Error).message);
    }
    await onChanged();
  };

  return (
    <>
      <div className="tabs" role="group" aria-label={t("lists.title")}>
        <button type="button" className={`btn ${active ? "" : "on"}`} aria-pressed={!active} onClick={() => select(null)}>{t("lists.all")} ({total})</button>
        {lists.map((l) => (
          <button key={l.id} type="button" className={`btn ${active?.id === l.id ? "on" : ""}`} aria-pressed={active?.id === l.id} onClick={() => select(l.id)}>
            <bdi>{l.name}</bdi> ({l.symbols.length})
          </button>
        ))}
        <button type="button" className="btn ghost" aria-expanded={form === "new"} onClick={() => setForm(form === "new" ? null : "new")}>＋ {t("lists.new")}</button>
      </div>
      {error && <div className="err" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {form === "new" && <div className="card" style={{ marginBottom: 16 }}><WatchListNameForm action={t("lists.create")} onSave={create} onCancel={() => setForm(null)} /></div>}
      {active && form !== "new" && (
        form === "rename"
          ? <div className="card" style={{ marginBottom: 16 }}><WatchListNameForm key={active.id} initial={active.name} action={t("common.save")} onSave={(name) => rename(active, name)} onCancel={() => setForm(null)} /></div>
          : (
            <div className="seg" style={{ marginBottom: 12 }}>
              <button type="button" className="btn sm" onClick={() => setForm("rename")}>{t("lists.rename")}</button>
              <button type="button" className="btn sm" onClick={() => void remove(active)}>{t("lists.delete")}</button>
            </div>
          )
      )}
    </>
  );
}
