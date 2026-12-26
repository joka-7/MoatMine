"use client";

import type { Portfolio } from "@/lib/api";
import { isSampleData } from "@/lib/dataSource";
import { date, ltr, money } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** For a book in more than one currency: the totals are dollars, and these are the rates behind them. */
export default function CurrencyNote({ portfolio }: { portfolio: Portfolio | null }) {
  const { t, lang } = useI18n();
  const fx = portfolio?.fx;
  if (!fx) return null;
  const rates = Object.entries(fx.rates).map(([currency, rate]) => ltr(`${money(1, currency, 0)} = ${money(rate, "USD", 4)}`)).join(" · ");
  return (
    <div className="sub" role="note" style={{ marginBottom: 16 }}>
      {t(isSampleData(fx.source) ? "currency.convertedSample" : "currency.converted", { rates, date: date(fx.as_of, lang) })}
    </div>
  );
}
