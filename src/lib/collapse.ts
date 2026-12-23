// Collapsed widgets on phones (below 768 px): the pure rules (tested in collapse.test.ts). The choices
// are per device (`lifehq-collapsed`, never synced); at 768 px and up every widget is expanded, and
// the choices are kept for when the screen is narrow again.

export const COLLAPSED_KEY = "lifehq-collapsed";

/** A choice made with the chevron, and the LifeHQ day (3 a.m. to 3 a.m.) it was made on. */
export interface CollapseChoice {
  collapsed: boolean;
  day: string;
}
export type CollapseChoices = Record<string, CollapseChoice>;

export function readChoices(raw: unknown): CollapseChoices {
  const out: CollapseChoices = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const c = v as Partial<CollapseChoice> | null;
    if (c && typeof c.collapsed === "boolean" && typeof c.day === "string") out[id] = { collapsed: c.collapsed, day: c.day };
  }
  return out;
}

export const setChoice = (choices: CollapseChoices, id: string, collapsed: boolean, day: string): CollapseChoices => ({
  ...choices,
  [id]: { collapsed, day },
});

/**
 * Whether a widget is collapsed. `auto` is a widget's own rule, worked out from its data (check-in:
 * the setting is on and today's evening part is done), or null when it has none. With no rule, the
 * last chevron choice stands. With one, a choice made today wins, and otherwise the rule decides:
 * closing out on another device collapses it here too, and the next day (from 3 a.m.) it's open again.
 */
export function isCollapsed(choice: CollapseChoice | undefined, today: string, auto: boolean | null): boolean {
  if (auto === null) return choice?.collapsed ?? false;
  if (choice && choice.day === today) return choice.collapsed;
  return auto;
}

/** Expand all / Collapse all (Menu > Widget settings, phones): every one of `ids` set at once, as if by its chevron today. */
export const setAll = (choices: CollapseChoices, ids: readonly string[], collapsed: boolean, day: string): CollapseChoices =>
  ids.reduce((acc, id) => setChoice(acc, id, collapsed, day), choices);

/** Whether every one of `ids` is already collapsed (or expanded), counting each widget's own rule (`auto`). */
export const allAre = (choices: CollapseChoices, ids: readonly string[], today: string, auto: Readonly<Record<string, boolean | null>>, collapsed: boolean) =>
  ids.length > 0 && ids.every((id) => isCollapsed(choices[id], today, auto[id] ?? null) === collapsed);
