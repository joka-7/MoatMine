"use client";

import { useState } from "react";
import WatchListNameForm from "./WatchListNameForm";
import type { WatchList } from "@/lib/api";
import { createWatchList, setOnWatchList } from "@/lib/data/watchLists";
import { useI18n } from "@/lib/i18n";

/** Which of the user's lists a stock is on, as checkboxes, and a field for a new list that starts with it. */
export default function WatchListChoices({ symbol, lists, onChanged }: { symbol: string; lists: readonly WatchList[]; onChanged: () => Promise<void> }) {
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const toggle = async (id: WatchList["id"], on: boolean) => {
    try {
      setError(null);
      await setOnWatchList(id, symbol, on);
    } catch (e) {
      setError((e as Error).message);
    }
    await onChanged();
  };
  const create = async (name: string) => {
    await setOnWatchList(await createWatchList(name), symbol, true);
    await onChanged();
  };
  return (
    <div>
      {lists.length > 0 && (
        <fieldset className="list-choices">
          <legend className="sub">{t("lists.choose", { symbol })}</legend>
          {lists.map((l) => (
            <label key={l.id}>
              <input type="checkbox" checked={l.symbols.includes(symbol)} onChange={(e) => void toggle(l.id, e.target.checked)} />
              {l.name}
            </label>
          ))}
        </fieldset>
      )}
      {error && <div className="err" role="alert">{error}</div>}
      <WatchListNameForm action={t("lists.createWith", { symbol })} onSave={create} />
    </div>
  );
}
