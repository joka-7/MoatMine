/**
 * A link from a data provider, kept only when it is a web address. Anything else (javascript:,
 * data:, a bare path) becomes undefined so it can never run script or leave the site oddly.
 */
export function webUrl(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}
