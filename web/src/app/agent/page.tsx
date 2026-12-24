"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import ChatPanel from "@/components/ChatPanel";
import { useI18n, type MessageKey } from "@/lib/i18n";

const SUGGESTIONS: readonly MessageKey[] = ["ai.suggestPortfolio", "ai.suggestTargets", "ai.suggestCompare", "ai.suggestWatchlist"];

/** The chat; `?q=` starts it from a question another page suggests. */
function Agent() {
  const { t } = useI18n();
  const draft = useSearchParams().get("q") ?? "";
  return <ChatPanel draft={draft} suggestions={SUGGESTIONS.map((k) => t(k))} />;
}

export default function AgentPage() {
  const { t } = useI18n();
  return (
    <>
      <div className="topbar">
        <div>
          <h1>{t("ai.agentTitle")}</h1>
          <div className="sub">{t("ai.agentIntro")}</div>
        </div>
      </div>
      <Suspense fallback={<div className="empty">{t("common.loading")}</div>}><Agent /></Suspense>
    </>
  );
}
