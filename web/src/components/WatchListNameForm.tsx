"use client";

import { useState } from "react";
import { MAX_LIST_NAME } from "@/lib/data/watchLists";
import { useI18n } from "@/lib/i18n";

/** One field for a list's name. The field clears after saving unless the form is closed by then. */
export default function WatchListNameForm({ initial = "", action, onSave, onCancel }: { initial?: string; action: string; onSave: (name: string) => Promise<void>; onCancel?: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    try {
      setError(null);
      await onSave(name.trim());
      setName("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label className="f">{t("lists.name")}
        <input value={name} maxLength={MAX_LIST_NAME} placeholder={t("lists.namePlaceholder")} onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="btn" disabled={!name.trim()}>{action}</button>
      {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>{t("common.cancel")}</button>}
      {error && <div className="err" role="alert">{error}</div>}
    </form>
  );
}
