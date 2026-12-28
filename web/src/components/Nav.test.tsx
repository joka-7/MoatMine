import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import Nav from "./Nav";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/") }));
vi.mock("./AuthShell", () => ({ SignOutLink: () => null }));

afterEach(cleanup);

function tabBar() {
  const bar = screen.getAllByRole("navigation", { name: "Main menu" }).at(1);
  if (!bar) throw new Error("the phone bar is missing");
  return bar;
}

describe("Nav", () => {
  it("puts four main pages and a More button in the phone bar, with the rest behind More", () => {
    render(<Nav />);
    const bar = within(tabBar());
    expect(bar.getAllByRole("link").map((a) => a.textContent)).toEqual(["Dashboard", "Portfolio", "Watchlist", "AI agent"]);

    fireEvent.click(bar.getByRole("button", { name: "More" }));
    expect(bar.getByRole("button", { name: "More" }).getAttribute("aria-expanded")).toBe("true");
    expect(bar.getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Markets", "News", "Compare", "Risk", "Buy plans", "Targets · PAPI", "Algorithms · PAPI", "Learn", "Risk profile", "Settings",
      "Dashboard", "Portfolio", "Watchlist", "AI agent",
    ]);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(bar.queryByRole("link", { name: "Settings" })).toBeNull();
  });

  it.each([
    ["/portfolio", "Portfolio", false],
    ["/settings", "More", true],
  ])("marks the phone bar for %s", (path, active, viaMore) => {
    vi.mocked(usePathname).mockReturnValue(path);
    render(<Nav />);
    const bar = within(tabBar());
    const current = viaMore ? bar.getByRole("button", { name: active }) : bar.getByRole("link", { name: active });
    expect(current.className).toContain("active");
  });
});
