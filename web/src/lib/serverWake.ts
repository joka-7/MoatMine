"use client";

import { useSyncExternalStore } from "react";

// The free server sleeps when idle and takes about a minute to start. Until then its host answers
// without CORS headers, which the browser reports as a network failure (a TypeError from fetch).
const RETRY_MS = 5_000;
const GIVE_UP_MS = 2 * 60_000;

let waiting = 0;
const listeners = new Set<() => void>();

function changeWaiting(by: 1 | -1): void {
  waiting += by;
  listeners.forEach((notify) => notify());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** True while at least one request is waiting for the server to start. */
export function useServerWaking(): boolean {
  return useSyncExternalStore(subscribe, () => waiting > 0, () => false);
}

function mayBeAsleep(error: unknown): boolean {
  return error instanceof TypeError && navigator.onLine;
}

/**
 * Run a request, repeating it while the server can't be reached, for up to two minutes.
 * Only for requests that are safe to repeat; an answer from the server, even an error, is returned as is.
 */
export async function untilAwake(request: () => Promise<Response>): Promise<Response> {
  try {
    return await request();
  } catch (e) {
    if (!mayBeAsleep(e)) throw e;
  }
  const giveUpAt = Date.now() + GIVE_UP_MS;
  changeWaiting(1);
  try {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      try {
        return await request();
      } catch (e) {
        if (!mayBeAsleep(e) || Date.now() >= giveUpAt) throw e;
      }
    }
  } finally {
    changeWaiting(-1);
  }
}
