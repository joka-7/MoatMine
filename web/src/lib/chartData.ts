import type { UTCTimestamp } from "lightweight-charts";
import { apiWithHeaders, type Candle } from "./api";

export interface LinePoint {
  readonly time: UTCTimestamp;
  readonly value: number;
}

/** Simple moving average of the closes, from the first bar that has `n` closes behind it. */
export function sma(bars: readonly Candle[], n: number): LinePoint[] {
  let sum = 0;
  return bars.flatMap((bar, i) => {
    sum += bar.c - (i >= n ? (bars[i - n]?.c ?? 0) : 0);
    return i >= n - 1 ? [{ time: bar.t as UTCTimestamp, value: +(sum / n).toFixed(2) }] : [];
  });
}

export const closes = (bars: readonly Candle[]): LinePoint[] => bars.map((b) => ({ time: b.t as UTCTimestamp, value: b.c }));

/** The last `days` of bars at `resolution`, with the data source the server names. */
export async function loadBars(symbol: string, resolution: string, days: number): Promise<{ bars: Candle[]; source: string }> {
  const end = Math.floor(Date.now() / 1000);
  const { data, headers } = await apiWithHeaders<Candle[]>(
    `/stocks/${encodeURIComponent(symbol)}/candles?resolution=${resolution}&start=${end - days * 86_400}&end=${end}`,
  );
  return { bars: data, source: headers.get("X-Data-Source") ?? "" };
}
