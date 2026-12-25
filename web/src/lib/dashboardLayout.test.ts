import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, moveSection, parseLayout, SECTIONS, toggleSection } from "./dashboardLayout";

describe("parseLayout", () => {
  it.each([null, "", "not json", "{}", "42"])("falls back to the full layout for %j", (saved) => {
    expect(parseLayout(saved)).toEqual(DEFAULT_LAYOUT);
  });

  it("keeps the saved order and choices, drops junk and repeats, and appends blocks it doesn't mention", () => {
    const layout = parseLayout(JSON.stringify([{ id: "news", visible: false }, { id: "gone" }, null, { id: "stats" }, { id: "news", visible: true }]));
    expect(layout.slice(0, 2)).toEqual([{ id: "news", visible: false }, { id: "stats", visible: true }]);
    expect(layout.map((s) => s.id).sort()).toEqual([...SECTIONS].sort());
  });
});

describe("toggleSection", () => {
  it("flips only the named block", () => {
    const layout = toggleSection(DEFAULT_LAYOUT, "news");
    expect(layout.filter((s) => !s.visible).map((s) => s.id)).toEqual(["news"]);
  });
});

describe("moveSection", () => {
  it("swaps with the neighbour, and does nothing past either end", () => {
    expect(moveSection(DEFAULT_LAYOUT, "market", -1).slice(0, 2).map((s) => s.id)).toEqual(["market", "stats"]);
    expect(moveSection(DEFAULT_LAYOUT, "stats", -1)).toEqual(DEFAULT_LAYOUT);
    expect(moveSection(DEFAULT_LAYOUT, "news", 1)).toEqual(DEFAULT_LAYOUT);
  });
});
