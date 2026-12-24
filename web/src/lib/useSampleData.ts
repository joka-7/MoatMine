"use client";

import { useEffect, useState } from "react";
import { apiWithHeaders } from "./api";
import { isSampleData } from "./dataSource";

let asked: Promise<boolean> | null = null;

/** Whether the server's quotes are made-up sample prices; asked once per visit. False until known. */
export function useSampleData(): boolean {
  const [sample, setSample] = useState(false);
  useEffect(() => {
    let live = true;
    asked ??= apiWithHeaders("/stocks/SPY/quote").then(({ headers }) => isSampleData(headers.get("X-Data-Source")));
    asked.then((s) => { if (live) setSample(s); }).catch(() => { asked = null; }); // unreachable API: the page itself says so; ask again next time
    return () => { live = false; };
  }, []);
  return sample;
}
