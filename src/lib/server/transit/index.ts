import "server-only";
import { coverage, lineTree, type Departure, type Ride, type TripDetail } from "@/lib/transitModel";
import type { TransitNetwork, TransitNetworkLine, TransitNetworkStation } from "@/lib/transitTypes";
import { gtfsSchedule } from "./gtfsSchedule";
import type { TransitProvider } from "./types";

/** GO and UP share stop IDs for the stations they share (Union, Bloor, Mount Dennis, Weston). */
const metrolinx = (stationId: string) => `metrolinx:${stationId}`;

/** Every agency the widget shows. Add one here (and to the data build) to add it everywhere. */
export const providers: TransitProvider[] = [gtfsSchedule("go", metrolinx), gtfsSchedule("up", metrolinx)];
const byId = new Map(providers.map((p) => [p.id, p]));
export const providerById = (id: string) => byId.get(id) ?? null;

/** "go" + "LW" → "go:LW" */
const ns = (agency: string, id: string) => `${agency}:${id}`;

/**
 * Stations, lines and line diagrams of every agency, with shared stations merged into one. Each
 * station lists the agency stops behind it, so queries go to every agency that serves it.
 */
export async function network(today: string): Promise<TransitNetwork> {
  const stations = new Map<string, TransitNetworkStation>();
  const lines: TransitNetworkLine[] = [];
  const agencies: TransitNetwork["agencies"] = {};
  const hubs: Record<string, string | null> = {};
  for (const p of providers) {
    const ix = await p.load();
    if (!ix) continue;
    const { data } = ix;
    agencies[p.id] = { generated: data.generated, ...coverage(data.dates, today) };
    hubs[p.id] = data.hub === null ? null : p.stationGroup(data.hub);
    const linesAt = new Map<string, Set<string>>();
    for (const t of data.trips) for (const s of data.patterns[t.p]) (linesAt.get(s) ?? linesAt.set(s, new Set()).get(s)!).add(ns(p.id, t.l));
    for (const s of data.stations) {
      const id = p.stationGroup(s.id);
      const st = stations.get(id) ?? { id, name: s.name, lat: s.lat, lon: s.lon, stops: [], lines: [] };
      st.stops.push(ns(p.id, s.id));
      st.lines.push(...(linesAt.get(s.id) ?? []));
      stations.set(id, st);
    }
    for (const l of data.lines) {
      const tree = lineTree(data, l.id);
      lines.push({
        id: ns(p.id, l.id),
        agency: p.id,
        name: l.name,
        color: l.color,
        text: l.text,
        tree: tree && { root: p.stationGroup(tree.root), children: Object.fromEntries(Object.entries(tree.children).map(([k, v]) => [p.stationGroup(k), v.map(p.stationGroup)])) },
      });
    }
  }
  return { hub: Object.values(hubs).find((h) => h !== null) ?? null, hubs, agencies, lines, stations: [...stations.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

/** The agency stops behind a station ID ("metrolinx:UN" → go UN, up UN). */
async function stopsOf(station: string): Promise<{ provider: TransitProvider; stop: string }[]> {
  const out: { provider: TransitProvider; stop: string }[] = [];
  for (const p of providers) {
    const ix = await p.load();
    if (!ix) continue;
    for (const s of ix.data.stations) if (p.stationGroup(s.id) === station) out.push({ provider: p, stop: s.id });
  }
  return out;
}

/** Agencies at these stops whose schedule doesn't cover the date (out of date: say so, don't guess). */
async function staleFor(stops: { provider: TransitProvider }[], date: string) {
  const out: string[] = [];
  for (const { provider } of stops) {
    const ix = await provider.load();
    if (!ix || !ix.dateIndex.has(date)) out.push(provider.id);
  }
  return [...new Set(out)];
}

const withIds = <T extends { line: string; agency: string }>(x: T) => ({ ...x, line: ns(x.agency, x.line) });

export async function departures(station: string, date: string): Promise<{ departures: Departure[]; stale: string[] } | null> {
  const stops = await stopsOf(station);
  if (!stops.length) return null;
  const all = (await Promise.all(stops.map(({ provider, stop }) => provider.departures(stop, date)))).flat();
  return {
    departures: all
      .map((d) => ({ ...withIds(d), ...(d.continues && { continues: { ...d.continues, line: ns(d.agency, d.continues.line) } }) }))
      .sort((a, b) => a.dep - b.dep),
    stale: await staleFor(stops, date),
  };
}

export async function trip(agency: string, key: string, service: string): Promise<TripDetail | null> {
  const p = providerById(agency);
  const d = p ? await p.trip(key, service) : null;
  if (!p || !d) return null;
  return {
    ...withIds(d),
    stops: d.stops.map((s) => ({ ...s, station: p.stationGroup(s.station) })),
    ...(d.continuesAt && { continuesAt: { ...d.continuesAt, station: p.stationGroup(d.continuesAt.station), line: ns(agency, d.continuesAt.line) } }),
  };
}

export async function rides(from: string, to: string, date: string): Promise<{ rides: Ride[]; stale: string[] } | null> {
  const [a, b] = await Promise.all([stopsOf(from), stopsOf(to)]);
  if (!a.length || !b.length) return null;
  const all: Ride[] = [];
  for (const { provider, stop } of a) {
    const to = b.find((x) => x.provider === provider);
    if (to) all.push(...(await provider.rides(stop, to.stop, date)).map((r) => ({ ...withIds(r), ...(r.via && { via: ns(r.agency, r.via) }) })));
  }
  return { rides: all.sort((x, y) => x.dep - y.dep), stale: await staleFor([...a, ...b], date) };
}
