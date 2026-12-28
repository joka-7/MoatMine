import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, type StrategyRules } from "../api";
import { setLocalMode } from "../localMode";
import { LocalStore, MemoryBackend } from "../store";
import { listStrategies, removeStrategy, runBacktest, saveStrategy } from "./strategies";

let store = new LocalStore(new MemoryBackend());
vi.mock("../api", () => ({ api: vi.fn() }));
vi.mock("../store/shared", () => ({ portfolioStore: () => Promise.resolve(store) }));
const mockedApi = vi.mocked(api);

const RULES: StrategyRules = {
  symbols: ["AAPL"], goal_annual_pct: 12, max_loss_pct: 15, amount: 10_000, hold_days: 365, intent: "growth",
  take_profit_pct: 24, stop_loss_pct: 15, max_hold_days: 365, max_position_pct: 10, max_volatility_pct: 40,
  above_sma200: true, min_momentum_pct: 0, rank_by: "momentum", review_days: 21, fee_pct: 0.1,
};

beforeEach(() => {
  store = new LocalStore(new MemoryBackend());
  mockedApi.mockReset();
  window.localStorage.clear();
});

describe("strategies on the server", () => {
  it.each<[string, () => Promise<unknown>, unknown[]]>([
    ["lists them", () => listStrategies(false), ["/strategies"]],
    ["creates one", () => saveStrategy(" Steady ", RULES, null), ["/strategies", { method: "POST", json: { name: "Steady", rules: RULES } }]],
    ["changes one", () => saveStrategy("Steady", RULES, 3), ["/strategies/3", { method: "PUT", json: { name: "Steady", rules: RULES } }]],
    ["deletes one", () => removeStrategy(3), ["/strategies/3", { method: "DELETE" }]],
  ])("%s", async (_name, act, request) => {
    mockedApi.mockResolvedValue({ id: 3 });
    await act();
    expect(mockedApi.mock.calls).toEqual([request]);
    expect(await store.list("strategies")).toEqual([]);
  });
});

describe("strategies on the device", () => {
  beforeEach(() => setLocalMode(true));

  it("saves, changes and deletes without telling the server", async () => {
    const id = await saveStrategy("Steady", RULES, null);
    expect(await saveStrategy("Bolder", { ...RULES, stop_loss_pct: null }, id)).toBe(id);
    expect(await listStrategies(true)).toEqual([{ id, name: "Bolder", rules: { ...RULES, stop_loss_pct: null } }]);

    await removeStrategy(id);
    expect(await listStrategies(true)).toEqual([]);
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it("refuses a blank name", async () => {
    await expect(saveStrategy("  ", RULES, null)).rejects.toThrow("Give the algorithm a name.");
  });
});

describe("runBacktest", () => {
  it("sends the symbols and the rules, and keeps the amount to itself", async () => {
    await runBacktest(RULES, 5);
    const json = mockedApi.mock.calls[0]?.[1]?.json as Record<string, unknown>;
    expect(json).toMatchObject({ symbols: ["AAPL"], years: 5, stop_loss_pct: 15 });
    expect(Object.keys(json)).not.toEqual(expect.arrayContaining(["amount"]));
  });
});
