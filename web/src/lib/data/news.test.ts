import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { LocalStore, MemoryBackend } from "../store";
import { newsFeed } from "./news";

let store = new LocalStore(new MemoryBackend());
vi.mock("../api", () => ({ api: vi.fn() }));
vi.mock("../store/shared", () => ({ portfolioStore: () => Promise.resolve(store) }));

const story = (url: string, datetime: number) => ({ headline: url, summary: "", url, source: "x", datetime, image: "" });

beforeEach(async () => {
  store = new LocalStore(new MemoryBackend());
  vi.mocked(api).mockReset();
  await store.put("holdings", { id: "h", accountId: "a", symbol: "AAPL", quantity: 1, avgCost: 1, openedAt: "2026-01-01T00:00:00Z" });
  await store.put("watchlist", { id: "w", symbol: "TSLA", note: "", alertAbove: null, alertBelow: null, createdAt: "2026-01-01T00:00:00Z" });
});

describe("newsFeed", () => {
  it("asks the server for the merged feed when the data lives there", async () => {
    vi.mocked(api).mockResolvedValue([]);
    await newsFeed(7, false);
    expect(vi.mocked(api).mock.calls).toEqual([["/news/feed?days=7"]]);
  });

  it("merges this device's symbols newest first, once per story, and survives one failing symbol", async () => {
    vi.mocked(api).mockImplementation(async (path: string) => (path.includes("AAPL") ? [story("a", 1), story("a", 1), story("b", 5)] : Promise.reject(new Error("busy"))) as never);
    expect((await newsFeed(7, true)).map((n) => [n.url, n.symbol, n.held])).toEqual([["b", "AAPL", true], ["a", "AAPL", true]]);
  });

  it("says so when no symbol's news could be loaded", async () => {
    vi.mocked(api).mockRejectedValue(new Error("busy"));
    await expect(newsFeed(7, true)).rejects.toThrow("busy");
  });
});
