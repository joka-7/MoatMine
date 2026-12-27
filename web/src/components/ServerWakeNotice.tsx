"use client";

import { useI18n } from "@/lib/i18n";
import { useServerWaking } from "@/lib/serverWake";

/** Says why pages are still empty while the sleeping server starts. */
export default function ServerWakeNotice() {
  const { t } = useI18n();
  const waking = useServerWaking();
  return <div role="status">{waking && <div className="card callout">{t("common.serverWaking")}</div>}</div>;
}
