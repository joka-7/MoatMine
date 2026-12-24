"use client";

import type { Portfolio } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/** Totals add every position up as dollars; Tel Aviv prices are in shekels, so say the sum is off. */
export default function MixedCurrencyNotice({ portfolio }: { portfolio: Portfolio | null }) {
  const { t } = useI18n();
  if (!portfolio?.holdings.some((h) => h.symbol.endsWith(".TA"))) return null;
  return <div className="err" role="note" style={{ marginBottom: 16 }}>{t("currency.mixed")}</div>;
}
