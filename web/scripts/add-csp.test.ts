import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { inlineScriptHashes, policy, withCsp } from "./add-csp.mjs";

const sha = (s: string) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
const PAGE = '<!DOCTYPE html><html><head><meta charSet="utf-8"/><script src="/_next/a.js" async=""></script></head>'
  + '<body><script>self.__next_f.push([1,"x"])</script><script>self.__next_f.push([1,"x"])</script><script id="b">var b=2</script></body></html>';

describe("inlineScriptHashes", () => {
  it.each([
    ["inline scripts only, each once, in page order", PAGE, [sha('self.__next_f.push([1,"x"])'), sha("var b=2")]],
    ["no inline scripts", '<head><script src="/a.js"></script></head>', []],
    ["an empty inline script", "<script></script>", []],
  ] as const)("%s", (_, html, expected) => {
    expect(inlineScriptHashes(html)).toEqual(expected);
  });
});

describe("policy", () => {
  it.each([
    ["with sign-in", "demo.firebaseapp.com", "frame-src https://demo.firebaseapp.com https://www.google.com;"],
    ["without sign-in", "", "frame-src 'none'"],
  ])("%s", (_, authDomain, frame) => {
    const p = policy(["'sha256-abc'"], { authDomain });
    expect(p).toMatch(/script-src 'self' https:\/\/apis\.google\.com [^;]*'sha256-abc'/);
    expect(p).not.toContain("'unsafe-eval'");
    expect(p).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(p).toContain(frame);
  });
});

describe("withCsp", () => {
  it("puts the policy first in <head>, before any script", () => {
    const out = withCsp(PAGE, { authDomain: "" });
    expect(out.indexOf('http-equiv="Content-Security-Policy"')).toBeLessThan(out.indexOf("<script"));
    expect(out.startsWith('<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy"')).toBe(true);
  });

  it.each([
    ["a page without <head>", "<html><body></body></html>", /no <head>/],
    ["a page that already has a policy", withCsp(PAGE, { authDomain: "" }), /already has/],
  ])("refuses %s", (_, html, error) => {
    expect(() => withCsp(html, { authDomain: "" })).toThrow(error);
  });
});
