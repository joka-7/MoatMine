import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import ChatPanel from "./ChatPanel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), api: vi.fn() }));

const MODELS = [{ id: "auto", label: "Auto", available: true }];
const SETTINGS = { config: { providers: [], ollamaUrl: "" }, favorite: null, external: null, supported: [], server_vendors: [] };

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(api).mockImplementation(async (path: string) => (path === "/ai/models" ? MODELS : SETTINGS) as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ChatPanel", () => {
  it("stays mounted in browsers whose scrollIntoView returns a promise", async () => {
    // Chrome now returns a promise; handing it to React as an effect cleanup crashed the whole page
    Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as unknown as Element["scrollIntoView"];
    const { unmount } = render(<ChatPanel suggestions={["How is my portfolio?"]} />);
    expect(await screen.findByRole("button", { name: "How is my portfolio?" })).toBeTruthy();
    expect(() => unmount()).not.toThrow();
  });
});
