"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Coming back to the app reloads anything older than this, so another device's edits show up. */
const STALE_ON_RETURN_MS = 30_000;

/**
 * Load a resource and keep the newest result. `key` names the resource: when it changes the old
 * data is dropped, and a slower response for an older key never overwrites the current one.
 * A null `load` means nothing to fetch yet.
 *
 * With `refreshMs` the resource stays current: it reloads on that interval while the app is on
 * screen, and when the user returns to it after a while. Hidden tabs ask for nothing.
 */
export function useLoader<T>(load: (() => Promise<T>) | null, key: string | null, { refreshMs }: { refreshMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!load);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const latest = useRef(0);
  const attemptedAt = useRef(0);
  const shownKey = useRef<string | null>(null);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const enabled = load !== null;

  const reload = useCallback(async () => {
    const run = loadRef.current;
    if (!run) return;
    const id = ++latest.current;
    if (shownKey.current !== key) {
      shownKey.current = key;
      setData(null);
      setError(null);
    }
    setLoading(true);
    attemptedAt.current = Date.now();
    try {
      const next = await run();
      if (id !== latest.current) return;
      setData(next);
      setUpdatedAt(Date.now());
      setError(null);
    } catch (e) {
      if (id === latest.current) setError((e as Error).message);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    if (enabled) reload();
  }, [reload, enabled]);

  useEffect(() => {
    if (!enabled || !refreshMs) return;
    const visible = () => document.visibilityState === "visible";
    const timer = window.setInterval(() => { if (visible()) void reload(); }, refreshMs);
    const onReturn = () => {
      if (visible() && Date.now() - attemptedAt.current >= Math.min(STALE_ON_RETURN_MS, refreshMs)) void reload();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [enabled, refreshMs, reload]);

  return { data, error, loading, updatedAt, reload, setData };
}
