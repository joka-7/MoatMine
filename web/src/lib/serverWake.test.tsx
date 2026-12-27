import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ServerWakeNotice from "@/components/ServerWakeNotice";
import { api } from "./api";

const unreachable = () => Promise.reject(new TypeError("Failed to fetch"));
const ok = () => Promise.resolve(new Response(JSON.stringify([1]), { status: 200 }));
const notice = () => screen.queryByRole("status")?.textContent ?? "";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("api while the server wakes up", () => {
  it("keeps asking until the server answers, and says why the page is waiting", async () => {
    fetchMock.mockImplementationOnce(unreachable).mockImplementationOnce(unreachable).mockImplementationOnce(ok);
    render(<ServerWakeNotice />);
    const result = api<number[]>("/watchlist");

    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    expect(notice()).toContain("waking up");
    await act(async () => vi.advanceTimersByTimeAsync(5_000));

    await expect(result).resolves.toEqual([1]);
    expect(notice()).toBe("");
  });

  it("reports the failure once the server has had time to wake", async () => {
    fetchMock.mockImplementation(unreachable);
    render(<ServerWakeNotice />);
    const failure = api("/watchlist").catch((e: unknown) => e);

    await act(async () => vi.advanceTimersByTimeAsync(180_000));

    expect(await failure).toBeInstanceOf(TypeError);
    expect(notice()).toBe("");
  });

  it.each([
    ["a change, which could be applied twice", { method: "POST", json: {} }, unreachable, true],
    ["an error the server itself answered with", {}, () => Promise.resolve(new Response("{}", { status: 502 })), true],
    ["a request made while the device is offline", {}, unreachable, false],
  ])("does not repeat %s", async (_name, init, response, onLine) => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(onLine);
    fetchMock.mockImplementation(response);

    await expect(api("/accounts", init)).rejects.toThrow();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
