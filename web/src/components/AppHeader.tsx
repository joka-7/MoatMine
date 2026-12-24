"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useSampleData } from "@/lib/useSampleData";
import AlertsBell from "./AlertsBell";
import SymbolSearch from "./SymbolSearch";

/** The bar above every page: find a stock, see alerts, and be told when prices are made up. */
export default function AppHeader() {
  const { t } = useI18n();
  const sample = useSampleData();
  return (
    <header className="apphead">
      <Link href="/" className="brand" aria-label="MoatMine"><i /></Link>
      <SymbolSearch shortcut />
      {sample && <span className="chip sample" title={t("header.sampleWhy")}>{t("header.sample")}</span>}
      <AlertsBell />
    </header>
  );
}
