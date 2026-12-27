import { localizedError } from "../i18n/current";
import { api, type WatchList } from "../api";
import { isLocalMode } from "../localMode";
import { newId, type PortfolioStore, type WatchListRecord } from "../store";
import { portfolioStore } from "../store/shared";

/** The server's limit too (`WatchListIn`). */
export const MAX_LIST_NAME = 60;

export const watchListItemId = (listId: string, symbol: string): string => `${listId}:${symbol}`;

async function localLists(): Promise<WatchList[]> {
  const store = await portfolioStore();
  const [lists, items, watched] = await Promise.all([store.list("watchLists"), store.list("watchListItems"), store.list("watchlist")]);
  const symbols = new Set(watched.map((w) => w.symbol)); // a sync can bring an item whose stock was removed on another device
  return [...lists]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((l) => ({
      id: l.id, name: l.name,
      symbols: items.filter((i) => i.listId === l.id && symbols.has(i.symbol)).map((i) => i.symbol).sort(),
    }));
}

/** The user's watch lists, oldest first, from this device in local mode, else from the server. */
export function listWatchLists(local: boolean): Promise<WatchList[]> {
  return local ? localLists() : api<WatchList[]>("/watch-lists");
}

/** The name as it will be stored on the device, refused when it is blank, too long or used by another list. */
async function checkedName(store: PortfolioStore, name: string, ownId: string | null): Promise<string> {
  const clean = name.trim();
  if (clean === "" || clean.length > MAX_LIST_NAME) throw localizedError("Give the list a name of up to 60 characters.");
  const taken = (await store.list("watchLists")).some((l) => l.name === clean && l.id !== ownId);
  if (taken) throw localizedError(`You already have a list called ${clean}`);
  return clean;
}

async function localList(store: PortfolioStore, id: number | string): Promise<WatchListRecord> {
  const stored = await store.get("watchLists", String(id));
  if (!stored) throw localizedError("That list no longer exists.");
  return stored;
}

/**
 * Create an empty list.
 *
 * @returns its id.
 * @throws Error when the name is blank, too long or already used.
 */
export async function createWatchList(name: string): Promise<WatchList["id"]> {
  if (!isLocalMode()) return (await api<WatchList>("/watch-lists", { method: "POST", json: { name } })).id;
  const store = await portfolioStore();
  const record = { id: newId(), name: await checkedName(store, name, null), createdAt: new Date().toISOString() };
  return (await store.put("watchLists", record)).id;
}

/** @throws Error when the list is gone, or the name is blank, too long or already used. */
export async function renameWatchList(id: WatchList["id"], name: string): Promise<void> {
  if (!isLocalMode()) {
    await api(`/watch-lists/${id}`, { method: "PUT", json: { name } });
    return;
  }
  const store = await portfolioStore();
  const stored = await localList(store, id);
  await store.put("watchLists", { ...stored, name: await checkedName(store, name, stored.id) });
}

/** Delete the list only: its stocks stay on the watchlist. */
export async function removeWatchList(id: WatchList["id"]): Promise<void> {
  if (!isLocalMode()) {
    await api(`/watch-lists/${id}`, { method: "DELETE" });
    return;
  }
  const store = await portfolioStore();
  const items = (await store.list("watchListItems")).filter((i) => i.listId === String(id));
  for (const item of items) await store.remove("watchListItems", item.id);
  await store.remove("watchLists", String(id));
}

/**
 * Put a stock on a list, watching it first if it isn't watched yet, or take it off (it stays watched).
 *
 * @throws Error when adding to a list that no longer exists.
 */
export async function setOnWatchList(id: WatchList["id"], symbol: string, on: boolean): Promise<void> {
  if (!isLocalMode()) {
    await api(`/watch-lists/${id}/symbols/${encodeURIComponent(symbol)}`, { method: on ? "PUT" : "DELETE" });
    return;
  }
  const store = await portfolioStore();
  const listId = String(id);
  const itemId = watchListItemId(listId, symbol);
  if (!on) {
    await store.remove("watchListItems", itemId);
    return;
  }
  await localList(store, id);
  if (!(await store.list("watchlist")).some((w) => w.symbol === symbol)) {
    await store.put("watchlist", { id: newId(), symbol, note: "", alertAbove: null, alertBelow: null, createdAt: new Date().toISOString() });
  }
  await store.put("watchListItems", { id: itemId, listId, symbol });
}

/** Take a stock that is no longer watched off every list on this device. */
export async function removeFromAllWatchLists(store: PortfolioStore, symbol: string): Promise<void> {
  const items = (await store.list("watchListItems")).filter((i) => i.symbol === symbol);
  for (const item of items) await store.remove("watchListItems", item.id);
}
