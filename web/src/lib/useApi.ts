"use client";

import { api } from "./api";
import { useLoader } from "./useLoader";

export function useApi<T>(path: string | null, options?: { refreshMs?: number }) {
  return useLoader<T>(path ? () => api<T>(path) : null, path, options);
}
