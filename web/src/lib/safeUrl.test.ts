import { describe, expect, it } from "vitest";
import { webUrl } from "./safeUrl";

describe("webUrl", () => {
  it.each([
    ["https://news.example.com/a?b=1", "https://news.example.com/a?b=1"],
    ["http://news.example.com/a", "http://news.example.com/a"],
    ["javascript:alert(1)", undefined],
    ["JavaScript:alert(1)", undefined],
    [" javascript:alert(1)", undefined],
    ["data:text/html,<script>alert(1)</script>", undefined],
    ["/relative/path", undefined],
    ["", undefined],
    [null, undefined],
    [undefined, undefined],
  ] as const)("%s → %s", (raw, expected) => {
    expect(webUrl(raw)).toBe(expected);
  });
});
