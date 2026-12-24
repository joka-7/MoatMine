"use client";

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_LAYOUT, parseLayout, type DashboardLayout } from "./dashboardLayout";

const KEY = "moatmine.dashboard";

/** The dashboard layout and a setter that remembers it in this browser. */
export function useDashboardLayout(): [DashboardLayout, (next: DashboardLayout) => void] {
  const [layout, setLayout] = useState<DashboardLayout>(DEFAULT_LAYOUT);

  useEffect(() => {
    try {
      setLayout(parseLayout(window.localStorage.getItem(KEY)));
    } catch {
      // storage blocked: the default layout stays
    }
  }, []);

  const save = useCallback((next: DashboardLayout) => {
    setLayout(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage blocked: the choice lasts until the page is closed
    }
  }, []);

  return [layout, save];
}
