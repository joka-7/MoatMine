import { api, type FeedItem, type NewsItem } from "../api";
import { portfolioStore } from "../store/shared";

const MAX_SYMBOLS = 25; // as on the server: stay inside the news provider's rate limits
const MAX_ITEMS = 60;

/** One symbol's news, or nothing when the provider fails for it: that should not empty the whole feed. */
async function newsOf(symbol: string, held: boolean, days: number): Promise<{ items: FeedItem[]; failure: Error | null }> {
  try {
    const items = await api<NewsItem[]>(`/stocks/${encodeURIComponent(symbol)}/news?days=${days}`);
    return { items: items.map((n) => ({ ...n, symbol, held })), failure: null };
  } catch (e) {
    return { items: [], failure: e as Error };
  }
}

async function localFeed(days: number): Promise<FeedItem[]> {
  const store = await portfolioStore();
  const [holdings, watched] = await Promise.all([store.list("holdings"), store.list("watchlist")]);
  const held = new Set(holdings.map((h) => h.symbol));
  const symbols = [...new Set([...held, ...watched.map((w) => w.symbol)])].slice(0, MAX_SYMBOLS);
  const results = await Promise.all(symbols.map((s) => newsOf(s, held.has(s), days)));
  const failure = results.find((r) => r.failure)?.failure;
  if (failure && results.every((r) => r.failure)) throw failure;
  const byStory = new Map(results.flatMap((r) => r.items).map((n) => [n.url || n.headline, n] as const));
  return [...byStory.values()].sort((a, b) => b.datetime - a.datetime).slice(0, MAX_ITEMS);
}

/**
 * News on everything the user holds or watches, newest first. In local mode the server doesn't
 * know those symbols, so the feed is put together here, one symbol at a time.
 *
 * @throws Error when no symbol's news could be loaded.
 */
export function newsFeed(days: number, local: boolean): Promise<FeedItem[]> {
  return local ? localFeed(days) : api<FeedItem[]>(`/news/feed?days=${days}`);
}
