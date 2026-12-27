import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { setLocalMode } from "../localMode";
import { LocalStore, MemoryBackend } from "../store";
import { addWatch, removeWatch } from "./watchlist";
import { createWatchList, listWatchLists, removeWatchList, renameWatchList, setOnWatchList } from "./watchLists";

let store = new LocalStore(new MemoryBackend());
vi.mock("../api", () => ({ api: vi.fn() }));
vi.mock("../store/shared", () => ({ portfolioStore: () => Promise.resolve(store) }));
const mockedApi = vi.mocked(api);

const onDevice = async () => (await listWatchLists(true)).map((l) => [l.name, l.symbols]);
const watched = async () => (await store.list("watchlist")).map((w) => w.symbol).sort();

beforeEach(() => {
  store = new LocalStore(new MemoryBackend());
  mockedApi.mockReset();
  window.localStorage.clear();
});

describe("watch lists on the server", () => {
  it.each<[string, () => Promise<unknown>, unknown[]]>([
    ["lists them", () => listWatchLists(false), ["/watch-lists"]],
    ["creates one", () => createWatchList("Chips"), ["/watch-lists", { method: "POST", json: { name: "Chips" } }]],
    ["renames one", () => renameWatchList(3, "Semis"), ["/watch-lists/3", { method: "PUT", json: { name: "Semis" } }]],
    ["deletes one", () => removeWatchList(3), ["/watch-lists/3", { method: "DELETE" }]],
    ["adds a stock", () => setOnWatchList(3, "^GSPC", true), ["/watch-lists/3/symbols/%5EGSPC", { method: "PUT" }]],
    ["takes a stock off", () => setOnWatchList(3, "NVDA", false), ["/watch-lists/3/symbols/NVDA", { method: "DELETE" }]],
  ])("%s", async (_name, act, request) => {
    mockedApi.mockResolvedValue({ id: 3 });
    await act();
    expect(mockedApi.mock.calls).toEqual([request]);
    expect(await store.list("watchLists")).toEqual([]);
  });
});

describe("watch lists on the device", () => {
  beforeEach(() => setLocalMode(true));

  it("puts a stock on several lists and watches it once, keeping its own alerts", async () => {
    await addWatch({ symbol: "NVDA", note: "why", alert_above: 900, alert_below: null });
    const [chips, later] = [await createWatchList(" Chips "), await createWatchList("Later")];
    await setOnWatchList(chips, "NVDA", true);
    await setOnWatchList(chips, "AMD", true);
    await setOnWatchList(later, "NVDA", true);

    expect(Object.fromEntries(await onDevice())).toEqual({ Chips: ["AMD", "NVDA"], Later: ["NVDA"] });
    expect(await watched()).toEqual(["AMD", "NVDA"]);
    expect((await store.list("watchlist")).find((w) => w.symbol === "NVDA")).toMatchObject({ note: "why", alertAbove: 900 });
  });

  it("keeps stocks watched when they leave a list or the list is deleted", async () => {
    const [chips, later] = [await createWatchList("Chips"), await createWatchList("Later")];
    await setOnWatchList(chips, "NVDA", true);
    await setOnWatchList(later, "NVDA", true);
    await setOnWatchList(chips, "NVDA", false);
    await removeWatchList(later);

    expect(await onDevice()).toEqual([["Chips", []]]);
    expect(await store.list("watchListItems")).toEqual([]);
    expect(await watched()).toEqual(["NVDA"]);
  });

  it("takes a stock that is no longer watched off its lists, for good", async () => {
    await setOnWatchList(await createWatchList("Chips"), "NVDA", true);
    await removeWatch((await store.list("watchlist"))[0]?.id ?? "");
    await addWatch({ symbol: "NVDA", note: "", alert_above: null, alert_below: null });
    expect(await onDevice()).toEqual([["Chips", []]]);
  });

  it("renames a list, and refuses a blank, long or used name", async () => {
    const chips = await createWatchList("Chips");
    await createWatchList("Banks");
    await expect(createWatchList("  ")).rejects.toThrow("up to 60");
    await expect(renameWatchList(chips, "x".repeat(61))).rejects.toThrow("up to 60");
    await expect(renameWatchList(chips, "Banks")).rejects.toThrow("already have a list called Banks");
    await renameWatchList(chips, "Chips"); // its own name is not taken
    await renameWatchList(chips, "Semis");
    expect((await onDevice()).map(([name]) => name).sort()).toEqual(["Banks", "Semis"]);
  });

  it("refuses to add to or rename a list that is gone", async () => {
    await expect(setOnWatchList("gone", "NVDA", true)).rejects.toThrow("no longer exists");
    await expect(renameWatchList("gone", "x")).rejects.toThrow("no longer exists");
    expect(await watched()).toEqual([]);
  });

  it("merges the same stock added to a list on two devices into one entry", async () => {
    const chips = await createWatchList("Chips");
    const other = new LocalStore(new MemoryBackend());
    await other.importAll(await store.exportAll(), "merge");
    await setOnWatchList(chips, "NVDA", true);
    await other.put("watchListItems", { id: `${chips}:NVDA`, listId: String(chips), symbol: "NVDA" });
    await store.importAll(await other.exportAll(), "merge");
    expect(await onDevice()).toEqual([["Chips", ["NVDA"]]]);
  });
});
