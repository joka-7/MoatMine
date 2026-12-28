import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Backtest, RiskProfile } from "@/lib/api";
import { runBacktest, saveStrategy } from "@/lib/data/strategies";
import StrategyEditor from "./StrategyEditor";

vi.mock("@/lib/data/strategies", () => ({ runBacktest: vi.fn(), saveStrategy: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./BacktestChart", () => ({ default: () => null }));

const PROFILE: RiskProfile = {
  saved: true, level: "moderate", answers: {}, paper_mode: true, max_position_pct: 8, max_sector_pct: 25, min_safety_score: 60,
  max_volatility_pct: 35, max_drawdown_pct: -20, min_market_cap_m: 2000, allow_penny_stocks: false, cooling_off_hours: 24,
};
const RESULT: Backtest = {
  start: "2023-01-03", end: "2026-01-02", benchmark_symbol: "SPY", data_source: "mock", invested_pct: 80, trades_closed: 2, win_rate_pct: 50,
  strategy: { total_return_pct: 20, annual_return_pct: 6, volatility_pct: 15, max_drawdown_pct: -12 },
  benchmark: { total_return_pct: 40, annual_return_pct: 12, volatility_pct: 14, max_drawdown_pct: -10 },
  goal: { annual_pct: 10, periods: 24, reached: 9, lost: 5, best_pct: 30, worst_pct: -11 },
  exits: { take_profit: 1, stop_loss: 1 }, skipped: ["ZZZZ"], curve: [],
  trades: [{ symbol: "NVDA", bought: "2023-01-04", sold: null, return_pct: 5, reason: null }],
};

const box = (name: string) => screen.getByRole("spinbutton", { name: new RegExp(name.replace(/[()]/g, "\\$&")) }) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });

beforeEach(() => {
  vi.mocked(runBacktest).mockReset().mockResolvedValue(RESULT);
  vi.mocked(saveStrategy).mockReset().mockResolvedValue(4);
});
afterEach(cleanup);

const open = (onSaved = vi.fn().mockResolvedValue(undefined)) => {
  render(<StrategyEditor strategy={null} profile={PROFILE} lists={[{ id: 1, name: "Chips", symbols: ["NVDA", "AMD"] }]} watched={[]} onSaved={onSaved} onClose={vi.fn()} />);
  return onSaved;
};

describe("StrategyEditor", () => {
  it("keeps the rules in step with the goals until the user changes a rule", () => {
    open();
    type("Loss you can take", "20");
    expect(box("Stop-loss at").value).toBe("20");
    expect(box("Most in one stock").value).toBe("8"); // the risk profile's limit

    type("Stop-loss at", "12");
    type("Loss you can take", "30");
    expect(box("Stop-loss at").value).toBe("12");

    fireEvent.click(screen.getByRole("button", { name: "Suggest again from my goals" }));
    expect(box("Stop-loss at").value).toBe("30");
  });

  it("warns when a rule goes past the risk profile", () => {
    open();
    type("Most in one stock", "50");
    expect(screen.getByText(/more in one stock than your risk profile allows/)).toBeTruthy();
    type("Highest volatility", "");
    expect(screen.getByText(/more volatile than your risk profile allows/)).toBeTruthy();
  });

  it("tests and saves the chosen list with the rules, and says when the result is out of date", async () => {
    const onSaved = open();
    expect((screen.getByRole("button", { name: "Test on the past" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "+ Chips (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Test on the past" }));

    await screen.findByText(/reached in 9 of 24 twelve-month periods/);
    expect(vi.mocked(runBacktest).mock.calls[0]).toEqual([expect.objectContaining({ symbols: ["NVDA", "AMD"], stop_loss_pct: 15 }), 5]);
    expect(screen.getByText(/these prices are made up/)).toBeTruthy();
    expect(screen.getByText(/companies that are known today/)).toBeTruthy();
    expect(screen.getByText(/ZZZZ/)).toBeTruthy();

    type("Stop-loss at", "5");
    expect(screen.getByText(/The rules changed since this test/)).toBeTruthy();

    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Chips for a year" } });
    fireEvent.click(screen.getByRole("button", { name: "Save algorithm" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(4));
    expect(vi.mocked(saveStrategy).mock.calls[0]).toEqual(["Chips for a year", expect.objectContaining({ stop_loss_pct: 5 }), null]);
  });

  it("shows why a test failed", async () => {
    vi.mocked(runBacktest).mockRejectedValue(new Error("no prices"));
    open();
    fireEvent.click(screen.getByRole("button", { name: "+ Chips (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Test on the past" }));
    expect((await screen.findByRole("alert")).textContent).toBe("no prices");
  });
});
