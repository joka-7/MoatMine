/** Which blocks the dashboard shows and in what order: the user's choice, kept in this browser. */

export const SECTIONS = ["stats", "market", "chart", "allocation", "holdings", "targets", "news"] as const;
export type SectionId = (typeof SECTIONS)[number];

export interface SectionChoice {
  readonly id: SectionId;
  readonly visible: boolean;
}
export type DashboardLayout = readonly SectionChoice[];

export const DEFAULT_LAYOUT: DashboardLayout = SECTIONS.map((id) => ({ id, visible: true }));

const isSection = (id: unknown): id is SectionId => (SECTIONS as readonly unknown[]).includes(id);

/** A saved layout, made whole: unknown or repeated blocks are dropped, and blocks added to the app since are appended. */
export function parseLayout(saved: string | null): DashboardLayout {
  if (!saved) return DEFAULT_LAYOUT;
  let raw: unknown;
  try {
    raw = JSON.parse(saved);
  } catch {
    return DEFAULT_LAYOUT; // edited or cut short: start over rather than show a broken page
  }
  if (!Array.isArray(raw)) return DEFAULT_LAYOUT;
  const known = new Map<SectionId, SectionChoice>();
  for (const entry of raw as unknown[]) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, visible } = entry as { id?: unknown; visible?: unknown };
    if (isSection(id) && !known.has(id)) known.set(id, { id, visible: visible !== false });
  }
  return [...known.values(), ...DEFAULT_LAYOUT.filter((s) => !known.has(s.id))];
}

export const toggleSection = (layout: DashboardLayout, id: SectionId): DashboardLayout =>
  layout.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s));

/** Move a block one place up (-1) or down (1); at either end nothing changes. */
export function moveSection(layout: DashboardLayout, id: SectionId, by: -1 | 1): DashboardLayout {
  const from = layout.findIndex((s) => s.id === id);
  const moved = layout[from];
  const displaced = layout[from + by];
  if (!moved || !displaced) return layout;
  return layout.map((s, i) => (i === from ? displaced : i === from + by ? moved : s));
}
