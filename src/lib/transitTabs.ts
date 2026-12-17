/*
 * The Transit widget's tabs, as saved in the synced `transit` key. Pure (no imports), shared by the
 * client and `npm test`. One tab per service, so the service ID is the tab ID. Each tab keeps its own
 * home station, default view and favourite trips. A new widget has no tabs: services appear only when
 * the user adds them, in the order added. Removing a tab (even the last) only hides it, like widgets:
 * its settings and label stay, so adding the service back later restores them.
 */

export interface FavoriteTrip {
  from: string;
  to: string;
}

/** A bus stop saved on a stop-based tab (MiWay), with the user's own name for it. */
export interface SavedStop {
  /** "miway:1234" */
  id: string;
  name?: string;
}

export interface TabSettings {
  home?: string;
  /** "home", "nearest", a favourite trip's id ("from>to") or, on a bus tab, a saved stop's ID. */
  view?: string;
  favorites?: FavoriteTrip[];
  /** Bus tabs: saved stops, in the order shown. */
  stops?: SavedStop[];
}

export interface TransitTab {
  /** The service's ID. */
  id: string;
  /** The user's own name for it; the service's label otherwise. */
  label?: string;
  /** Removed from the card (its settings are kept). */
  hidden?: true;
}

export interface TransitSettingsV2 {
  v: 2;
  /** In the order shown. */
  tabs: TransitTab[];
  byTab: Record<string, TabSettings>;
}

/** The first service: v1 settings (one set, no tabs) belong to it. */
export const LEGACY_SERVICE = "trains";

const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

function cleanTab(raw: unknown): TabSettings {
  if (!isObject(raw)) return {};
  const out: TabSettings = {};
  if (typeof raw.home === "string" && raw.home) out.home = raw.home;
  if (typeof raw.view === "string" && raw.view) out.view = raw.view;
  if (Array.isArray(raw.favorites)) {
    const favs = raw.favorites.filter(
      (f): f is FavoriteTrip => isObject(f) && typeof f.from === "string" && typeof f.to === "string" && !!f.from && !!f.to && f.from !== f.to,
    );
    if (favs.length) out.favorites = favs.map((f) => ({ from: f.from, to: f.to }));
  }
  if (Array.isArray(raw.stops)) {
    const seen = new Set<string>();
    const stops: SavedStop[] = [];
    for (const s of raw.stops) {
      if (!isObject(s) || typeof s.id !== "string" || !s.id || seen.has(s.id)) continue;
      seen.add(s.id);
      stops.push({ id: s.id, ...(typeof s.name === "string" && s.name.trim() && { name: s.name.trim().slice(0, 40) }) });
    }
    if (stops.length) out.stops = stops;
  }
  return out;
}

/**
 * Whatever is saved (v2, the old single set, or nothing) as v2. Nothing saved: no tabs. Old v1
 * settings (one set, before tabs) were the trains': they become the GO Transit tab (id "trains"). New services are
 * never added on their own. Unknown tabs are kept, not shown, so a service that comes back finds
 * its settings.
 */
export function migrateTransit(raw: unknown): TransitSettingsV2 {
  let s: TransitSettingsV2;
  if (isObject(raw) && raw.v === 2 && Array.isArray(raw.tabs)) {
    const seen = new Set<string>();
    const tabs: TransitTab[] = [];
    for (const t of raw.tabs) {
      if (!isObject(t) || typeof t.id !== "string" || !t.id || seen.has(t.id)) continue;
      seen.add(t.id);
      tabs.push({
        id: t.id,
        ...(typeof t.label === "string" && t.label.trim() && { label: t.label.trim() }),
        ...(t.hidden === true && { hidden: true as const }),
      });
    }
    const byTab: Record<string, TabSettings> = {};
    if (isObject(raw.byTab)) for (const [id, v] of Object.entries(raw.byTab)) byTab[id] = cleanTab(v);
    s = { v: 2, tabs, byTab };
  } else if (isObject(raw)) {
    // v1: { home, view, favorites }, the trains' settings before tabs existed: keep them as the GO Transit tab (id "trains").
    const legacy = cleanTab(raw);
    s = { v: 2, tabs: [{ id: LEGACY_SERVICE }], byTab: Object.keys(legacy).length ? { [LEGACY_SERVICE]: legacy } : {} };
  } else {
    s = { v: 2, tabs: [], byTab: {} };
  }
  return s;
}

/** Tabs to show: not removed and still a known service. */
export const visibleTabs = (s: TransitSettingsV2, services: readonly string[]) => s.tabs.filter((t) => !t.hidden && services.includes(t.id));

/** Services that can be added: known and removed. */
export const addableTabs = (s: TransitSettingsV2, services: readonly string[]) => services.filter((id) => !visibleTabs(s, services).some((t) => t.id === id));

/** The tab to open: the one last used on this device if it's still shown, else the first. */
export function currentTab(s: TransitSettingsV2, services: readonly string[], lastUsed: string | null): string | null {
  const shown = visibleTabs(s, services);
  return shown.find((t) => t.id === lastUsed)?.id ?? shown[0]?.id ?? null;
}

/** Hide a tab, keeping its settings and label (removing the last brings back the empty state). */
export function removeTab(s: TransitSettingsV2, id: string, services: readonly string[]): TransitSettingsV2 {
  if (!visibleTabs(s, services).some((t) => t.id === id)) return s;
  return { ...s, tabs: s.tabs.map((t) => (t.id === id ? { ...t, hidden: true as const } : t)) };
}

/** Show a service's tab again, at the end, with whatever settings and label it had. */
export function addTab(s: TransitSettingsV2, id: string): TransitSettingsV2 {
  const old = s.tabs.find((t) => t.id === id);
  const tab: TransitTab = { id, ...(old?.label && { label: old.label }) };
  return { ...s, tabs: [...s.tabs.filter((t) => t.id !== id), tab] };
}

/** Move a shown tab one place among the shown tabs (hidden ones keep their place). */
export function moveTab(s: TransitSettingsV2, id: string, by: -1 | 1, services: readonly string[]): TransitSettingsV2 {
  const shown = visibleTabs(s, services).map((t) => t.id);
  const i = shown.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= shown.length) return s;
  const a = s.tabs.findIndex((t) => t.id === shown[i]);
  const b = s.tabs.findIndex((t) => t.id === shown[j]);
  const tabs = [...s.tabs];
  [tabs[a], tabs[b]] = [tabs[b], tabs[a]];
  return { ...s, tabs };
}

/** The shown tabs in a new order (a drop); hidden ones keep their slots. */
export function reorderTabs(s: TransitSettingsV2, order: readonly string[], services: readonly string[]): TransitSettingsV2 {
  const shown = visibleTabs(s, services).map((t) => t.id);
  if (order.length !== shown.length || !shown.every((id) => order.includes(id))) return s;
  const queue = [...order];
  const byId = new Map(s.tabs.map((t) => [t.id, t]));
  return { ...s, tabs: s.tabs.map((t) => (shown.includes(t.id) ? byId.get(queue.shift()!)! : t)) };
}

/** Rename a tab; an empty name goes back to the service's own label. */
export function renameTab(s: TransitSettingsV2, id: string, label: string): TransitSettingsV2 {
  const name = label.trim().slice(0, 40);
  return {
    ...s,
    tabs: s.tabs.map((t) => {
      if (t.id !== id) return t;
      const { label: _old, ...rest } = t;
      void _old;
      return name ? { ...rest, label: name } : rest;
    }),
  };
}

/** Change one tab's own settings. */
export function updateTab(s: TransitSettingsV2, id: string, patch: Partial<TabSettings>): TransitSettingsV2 {
  const next: TabSettings = { ...s.byTab[id], ...patch };
  for (const k of Object.keys(next) as (keyof TabSettings)[]) if (next[k] === undefined) delete next[k];
  return { ...s, byTab: { ...s.byTab, [id]: next } };
}

// ---------- saved stops (bus tabs) ----------

/** Save a stop at the end (once). */
export const addStop = (stops: readonly SavedStop[], id: string): SavedStop[] => (stops.some((s) => s.id === id) ? [...stops] : [...stops, { id }]);

/** Rename a saved stop; an empty name goes back to the stop's own. */
export function renameStop(stops: readonly SavedStop[], id: string, name: string): SavedStop[] {
  const n = name.trim().slice(0, 40);
  return stops.map((s) => (s.id === id ? (n ? { id, name: n } : { id }) : s));
}

export const removeStop = (stops: readonly SavedStop[], id: string): SavedStop[] => stops.filter((s) => s.id !== id);

/** The saved stops in a new order (a drop); ignored unless it has exactly the same stops. */
export function reorderStops(stops: readonly SavedStop[], order: readonly string[]): SavedStop[] {
  if (order.length !== stops.length || !stops.every((s) => order.includes(s.id))) return [...stops];
  return order.map((id) => stops.find((s) => s.id === id)!);
}

// ---------- regions (the Add transit list) ----------

export interface Region {
  country: string;
  /** Province or state; none for a service across the whole country (VIA Rail). */
  area?: string;
}

/** "Ontario, Canada", or "Canada-wide" */
export const regionName = (r: Region) => (r.area ? `${r.area}, ${r.country}` : `${r.country}-wide`);

/**
 * Services under their region's heading, regions in the order they first appear (only regions with a
 * service), except that a country-wide region comes before that country's provinces or states.
 */
export function servicesByRegion<S extends { region: Region }>(services: readonly S[]): { region: string; services: S[] }[] {
  const out: { region: string; country: string; wide: boolean; services: S[] }[] = [];
  for (const s of services) {
    const name = regionName(s.region);
    const group = out.find((g) => g.region === name);
    if (group) group.services.push(s);
    else out.push({ region: name, country: s.region.country, wide: !s.region.area, services: [s] });
  }
  const firstOf = (country: string) => out.findIndex((g) => g.country === country);
  return out
    .map((g, i) => ({ g, key: g.wide ? firstOf(g.country) - 0.5 : i }))
    .sort((a, b) => a.key - b.key)
    .map(({ g }) => ({ region: g.region, services: g.services }));
}
