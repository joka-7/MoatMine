"use client";

import { DEFAULT_LAYOUT, moveSection, toggleSection, type DashboardLayout } from "@/lib/dashboardLayout";
import { useI18n } from "@/lib/i18n";

/** Lets the user pick the dashboard's blocks and their order; every change applies at once. */
export default function DashboardCustomiser({ layout, onChange, onClose }: { layout: DashboardLayout; onChange: (next: DashboardLayout) => void; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <section className="card" style={{ marginBottom: 16 }} aria-label={t("layout.title")}>
      <h2>{t("layout.title")}</h2>
      <p className="sub" style={{ marginTop: 0 }}>{t("layout.hint")}</p>
      <ul className="layout-list">
        {layout.map(({ id, visible }, i) => {
          const name = t(`layout.${id}`);
          return (
            <li key={id}>
              <label><input type="checkbox" checked={visible} onChange={() => onChange(toggleSection(layout, id))} /> {name}</label>
              <button type="button" className="btn sm" disabled={i === 0} aria-label={t("layout.up", { name })} onClick={() => onChange(moveSection(layout, id, -1))}>↑</button>
              <button type="button" className="btn sm" disabled={i === layout.length - 1} aria-label={t("layout.down", { name })} onClick={() => onChange(moveSection(layout, id, 1))}>↓</button>
            </li>
          );
        })}
      </ul>
      <div className="seg">
        <button type="button" className="btn primary" onClick={onClose}>{t("layout.done")}</button>
        <button type="button" className="btn ghost" onClick={() => onChange(DEFAULT_LAYOUT)}>{t("layout.reset")}</button>
      </div>
    </section>
  );
}
