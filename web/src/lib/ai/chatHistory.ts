import type { ChatMsg } from "../api";

/**
 * The AI conversation, kept in this browser so that leaving the page doesn't lose it. One per
 * signed-in user and per stock (plus a general one), and cleared on sign-out: it quotes the
 * user's portfolio, and the next person at this computer must not find it.
 */

const PREFIX = "moatmine.chat.";
/** Older messages are dropped: they cost tokens on every question, and the API takes at most 100. */
export const MAX_MESSAGES = 40;

const keyFor = (user: string, symbol: string | undefined): string => `${PREFIX}${encodeURIComponent(user)}.${symbol ?? ""}`;

function isMessage(m: unknown): m is ChatMsg {
  if (typeof m !== "object" || m === null) return false;
  const { role, content, meta } = m as Record<string, unknown>;
  return (role === "user" || role === "assistant") && typeof content === "string" && (meta === undefined || typeof meta === "string");
}

/** The newest messages, starting with a question: AI providers refuse a conversation that opens with an answer. */
export function recent(messages: readonly ChatMsg[]): ChatMsg[] {
  const tail = messages.slice(-MAX_MESSAGES);
  const first = tail.findIndex((m) => m.role === "user");
  return first === -1 ? [] : tail.slice(first);
}

export function loadChat(user: string, symbol: string | undefined): ChatMsg[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(keyFor(user, symbol)) ?? "[]");
    return Array.isArray(saved) ? saved.filter(isMessage) : [];
  } catch {
    return []; // storage blocked or the entry was cut short: start a new conversation
  }
}

export function saveChat(user: string, symbol: string | undefined, messages: readonly ChatMsg[]): void {
  try {
    if (messages.length) window.localStorage.setItem(keyFor(user, symbol), JSON.stringify(messages.slice(-MAX_MESSAGES)));
    else window.localStorage.removeItem(keyFor(user, symbol));
  } catch {
    // storage blocked or full: the conversation lasts until the page is closed
  }
}

/** Forget every conversation in this browser. */
export function clearChats(): void {
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith(PREFIX)) window.localStorage.removeItem(key);
  } catch {
    // storage blocked: nothing was saved
  }
}
