// Adds a Content-Security-Policy <meta> to every page of the static export, for GitHub Pages,
// which can't send response headers. The desktop app gets its own policy from tauri.conf.json
// instead, so this runs only in pages.yml:  node scripts/add-csp.mts out
//
// Next.js writes inline <script> tags into each page; instead of allowing any inline script, the
// policy lists the SHA-256 of the exact ones on that page, so an injected script can't run.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export interface CspOptions {
  /** Firebase auth domain; its sign-in helper frame is allowed. Empty when sign-in is off. */
  readonly authDomain: string;
}

const INLINE_SCRIPT = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;

/** SHA-256 source expressions for every inline script in `html`, deduplicated, in page order. */
export function inlineScriptHashes(html: string): string[] {
  const hashes = [...html.matchAll(INLINE_SCRIPT)]
    .map((m) => m[1] ?? "")
    .filter((body) => body.length > 0)
    .map((body) => `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
  return [...new Set(hashes)];
}

/** The policy for one page. */
export function policy(hashes: readonly string[], { authDomain }: CspOptions): string {
  return [
    "default-src 'self'",
    // apis.google.com: Firebase Auth's loader for its sign-in frame; google.com and gstatic.com:
    // reCAPTCHA, which Firebase Auth uses when sign-in abuse protection is turned on
    `script-src 'self' https://apis.google.com https://www.google.com https://www.gstatic.com ${hashes.join(" ")}`.trimEnd(),
    // React writes inline style attributes
    "style-src 'self' 'unsafe-inline'",
    // news thumbnails come from many publishers
    "img-src 'self' data: https:",
    "font-src 'self' data:",
    // The API address and the AI providers are chosen in Settings, so any HTTPS host stays
    // reachable, and localhost for a local API or Ollama.
    "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
    `frame-src ${authDomain ? `https://${authDomain} https://www.google.com` : "'none'"}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/** `html` with the policy <meta> as the first thing in <head>, so it covers every script after it. */
export function withCsp(html: string, options: CspOptions): string {
  if (html.includes('http-equiv="Content-Security-Policy"')) throw new Error("page already has a Content-Security-Policy");
  const head = /<head[^>]*>/i.exec(html);
  if (!head) throw new Error("page has no <head>");
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy(inlineScriptHashes(html), options)}"/>`;
  const at = head.index + head[0].length;
  return html.slice(0, at) + meta + html.slice(at);
}

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith(".html") ? [path] : [];
  });
}

function main(outDir: string | undefined): void {
  if (!outDir) throw new Error("usage: node scripts/add-csp.mts <export dir>");
  const options: CspOptions = { authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "" };
  const files = htmlFiles(outDir);
  if (!files.length) throw new Error(`no .html files under ${outDir}`);
  for (const file of files) writeFileSync(file, withCsp(readFileSync(file, "utf8"), options));
  process.stdout.write(`Content-Security-Policy added to ${files.length} pages\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2]);
