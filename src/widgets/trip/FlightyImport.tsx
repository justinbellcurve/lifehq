"use client";

import { useId, useMemo, useState } from "react";
import { UploadIcon } from "@/components/icons";
import { useAirports, useHomeAirports } from "@/lib/airports";
import {
  applyImport,
  flightStatuses,
  flightsRoute,
  groupFlights,
  parseFlighty,
  tripName,
  type FlightStatus,
  type FlightyParse,
  type ImportGroup,
} from "@/lib/flighty";
import { datePart, newId, type Trip } from "@/lib/trips";

const MAX_BYTES = 5_000_000;

interface Props {
  trips: Trip[];
  /** Save: `apply` turns the latest saved trips into the trips after the import. */
  onConfirm: (apply: (current: Trip[]) => Trip[], summary: string) => void;
}

const day = (k: string, year = true) =>
  new Date(`${k}T12:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(year && { year: "numeric" }) });
/** "Feb 10 – 16, 2027"-ish: "Feb 10 – Feb 16, 2027", or both years when it crosses one. */
function range(start: string, end: string) {
  if (start === end) return day(start);
  return start.slice(0, 4) === end.slice(0, 4) ? `${day(start, false)} – ${day(end)}` : `${day(start)} – ${day(end)}`;
}

/**
 * Import a Flighty CSV export: parsed here in the browser (never uploaded), grouped into trips, and
 * shown for review. Trips can be renamed, left out, merged with the next one or split at a flight.
 * Nothing is saved until confirmed. Booking refs are imported but never shown in this preview.
 */
export function FlightyImport({ trips, onConfirm }: Props) {
  const id = useId();
  const [pasted, setPasted] = useState("");
  // A chosen file is read but never shown (it can hold booking refs); pasting replaces it.
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [fileNote, setFileNote] = useState("");
  const text = file?.text ?? pasted;
  const airports = useAirports(true);
  const home = useHomeAirports();
  const codesKey = home.codes.join(",");
  const codes = useMemo(() => (codesKey ? codesKey.split(",") : []), [codesKey]);

  const parsed = useMemo((): { data: FlightyParse } | { error: string } | null => {
    if (!text.trim() || !airports) return null;
    try {
      return { data: parseFlighty(text, airports) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Couldn't read the file." };
    }
  }, [text, airports]);
  const data = parsed && "data" in parsed ? parsed.data : null;
  const status = useMemo(() => (data ? flightStatuses(data.flights, trips) : new Map<string, FlightStatus>()), [data, trips]);
  const initial = useMemo<ImportGroup[]>(
    () => (data ? groupFlights(data.flights, codes).map((flights) => ({ key: flights[0].stop.id, flights })) : []),
    [data, codes],
  );
  // Edits (rename, exclude, merge, split) apply to this parse; a new file starts over.
  const [edits, setEdits] = useState<{ base: ImportGroup[]; groups: ImportGroup[] } | null>(null);
  const groups = edits?.base === initial ? edits.groups : initial;
  const setGroups = (next: ImportGroup[]) => setEdits({ base: initial, groups: next });
  const [showDone, setShowDone] = useState(false);
  const [splitting, setSplitting] = useState<string | null>(null);

  async function onFile(picked: File | undefined) {
    if (!picked) return;
    if (picked.size > MAX_BYTES) return setFileNote(`${picked.name} is too large for a Flighty export.`);
    setFileNote(`${picked.name} (read on this device)`);
    setFile({ name: picked.name, text: await picked.text() });
    setPasted("");
  }


  const tripTitle = (tripId: string) => trips.find((t) => t.id === tripId)?.title ?? "a saved trip";
  const info = (g: ImportGroup) => {
    const st = g.flights.map((f) => status.get(f.stop.id));
    const fresh = st.filter((s) => s?.kind === "new").length;
    const target = st.find((s): s is Exclude<FlightStatus, { kind: "new" }> => !!s && s.kind !== "new");
    return { fresh, known: g.flights.length - fresh, target };
  };
  const rows = groups.map((g, i) => ({ g, i, ...info(g) }));
  const active = rows.filter((r) => r.fresh > 0);
  const done = rows.filter((r) => r.fresh === 0);
  const included = active.filter((r) => !r.g.excluded);
  const toImport = included.reduce((n, r) => n + r.fresh, 0);
  const newTrips = included.filter((r) => !r.target).length;
  const duplicates = data ? data.flights.filter((f) => status.get(f.stop.id)?.kind !== "new").length : 0;

  const merge = (i: number) => setGroups([...groups.slice(0, i), { ...groups[i], flights: [...groups[i].flights, ...groups[i + 1].flights] }, ...groups.slice(i + 2)]);
  const split = (i: number, at: number) => {
    const g = groups[i];
    setGroups([
      ...groups.slice(0, i),
      { ...g, flights: g.flights.slice(0, at) },
      { key: g.flights[at].stop.id, flights: g.flights.slice(at) },
      ...groups.slice(i + 1),
    ]);
    setSplitting(null);
  };
  const patch = (i: number, p: Partial<ImportGroup>) => setGroups(groups.map((g, j) => (j === i ? { ...g, ...p } : g)));

  function confirm() {
    const plan = groups;
    const st = status;
    onConfirm(
      (current) => applyImport(current, plan, st, codes, newId),
      `Imported ${toImport} ${toImport === 1 ? "flight" : "flights"}${newTrips ? ` (${newTrips} new ${newTrips === 1 ? "trip" : "trips"})` : ""}.`,
    );
  }

  // A render function, not a component: inputs keep focus across re-renders.
  const renderRow = (r: (typeof rows)[number]) => {
    const { g, i } = r;
    const first = g.flights[0].stop;
    const last = g.flights.at(-1)!.stop;
    const start = datePart(first.start);
    const end = datePart(last.end || last.start);
    const nameId = `${id}-name-${g.key}`;
    const next = groups[i + 1];
    return (
      <li key={g.key} className={`grid gap-2 rounded-xl border border-line p-3 ${g.excluded ? "opacity-60" : ""}`}>
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-3 size-5 shrink-0 accent-accent"
            aria-label={`Import ${g.name ?? tripName(g.flights, codes)}`}
            checked={!g.excluded}
            onChange={(e) => patch(i, { excluded: !e.target.checked })}
          />
          <div className="grid min-w-0 flex-1 gap-1">
            {r.target ? (
              <p className="py-2 font-medium">
                Adds {r.fresh} to &ldquo;{tripTitle(r.target.tripId)}&rdquo;
              </p>
            ) : (
              <>
                <label htmlFor={nameId} className="sr-only">
                  Trip name
                </label>
                <input
                  id={nameId}
                  className="field font-medium"
                  value={g.name ?? tripName(g.flights, codes)}
                  onChange={(e) => patch(i, { name: e.target.value })}
                />
              </>
            )}
            <p className="text-sm text-muted">
              {range(start, end)} · {g.flights.length} {g.flights.length === 1 ? "flight" : "flights"}
              {r.known > 0 && ` · ${r.known} already saved`}
            </p>
            <p className="truncate font-mono text-sm">{flightsRoute(g.flights)}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-x-2">
          {g.flights.length > 1 && (
            <button
              type="button"
              className="btn-ghost min-h-11 px-2 text-sm font-medium"
              aria-expanded={splitting === g.key}
              onClick={() => setSplitting(splitting === g.key ? null : g.key)}
            >
              Split…
            </button>
          )}
          {next && (
            <button type="button" className="btn-ghost min-h-11 px-2 text-sm font-medium" onClick={() => merge(i)}>
              Merge with next ({range(datePart(next.flights[0].stop.start), datePart(next.flights[0].stop.start))})
            </button>
          )}
        </div>
        {splitting === g.key && (
          <ol className="grid gap-1 rounded-lg bg-sunk p-2 text-sm">
            {g.flights.map((f, at) => (
              <li key={f.stop.id} className="grid gap-1">
                {at > 0 && (
                  <button type="button" className="btn-ghost min-h-11 w-fit px-2 font-medium text-accent" onClick={() => split(i, at)}>
                    Split here: new trip from {f.stop.from}
                  </button>
                )}
                <span className="px-2 tabular-nums">{f.label}</span>
              </li>
            ))}
          </ol>
        )}
      </li>
    );
  };

  return (
    <div className="grid gap-4 px-2">
      <p className="text-sm text-muted">
        In Flighty: Settings → Export flights, then choose the CSV here. It&apos;s read on this device and never uploaded. Canceled
        flights are skipped, and flights already saved aren&apos;t added twice.
      </p>
      <label className="btn inline-flex w-fit cursor-pointer items-center gap-2 font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
        <UploadIcon width={18} height={18} />
        Choose the CSV file
        <input type="file" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {fileNote && <p className="-mt-2 text-sm text-muted">{fileNote}</p>}
      <div className="grid gap-1">
        <label htmlFor={id} className="label">
          Or paste it
        </label>
        <textarea
          id={id}
          className="field min-h-24 resize-y font-mono text-xs"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder="Date,Airline,Flight,From,To,…"
          value={pasted}
          onChange={(e) => {
            setPasted(e.target.value);
            setFile(null);
            setFileNote("");
          }}
        />
      </div>

      {text.trim() && !airports && <p className="text-sm text-muted">Loading airports…</p>}
      {parsed && "error" in parsed && (
        <p role="alert" className="text-sm text-warn">
          {parsed.error}
        </p>
      )}

      {data && (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Import summary">
            <Count label="To import" value={toImport} />
            <Count label="Canceled (skipped)" value={data.canceled.length} />
            <Count label="Already saved" value={duplicates} />
            <Count label="Airports not found" value={data.unknownAirports.length} warn={data.unknownAirports.length > 0} />
          </dl>
          {data.unknownAirports.length > 0 && (
            <p className="text-sm text-warn">
              Not in the airport list: {data.unknownAirports.join(", ")}. Those flights keep the code and are flagged to fix.
            </p>
          )}
          {data.problems.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-warn">{data.problems.length} rows couldn&apos;t be read</summary>
              <ul className="mt-1 grid gap-0.5 text-muted">
                {data.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </details>
          )}
          {data.canceled.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">Skipped: {data.canceled.length} canceled</summary>
              <ul className="mt-1 grid gap-0.5 text-muted tabular-nums">
                {data.canceled.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </details>
          )}

          <section className="grid gap-2" aria-label="Proposed trips">
            <h3 className="label">
              {active.length ? `${active.length} ${active.length === 1 ? "trip" : "trips"} with new flights` : "Nothing new to import"}
            </h3>
            <ul className="grid gap-2">
              {active.map(renderRow)}
            </ul>
            {done.length > 0 && (
              <button type="button" className="btn-ghost min-h-11 w-fit px-2 text-sm font-medium" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
                {showDone ? "Hide" : "Show"} {done.length} {done.length === 1 ? "trip" : "trips"} already saved
              </button>
            )}
            {showDone && (
              <ul className="grid gap-2">
                {done.map(renderRow)}
              </ul>
            )}
          </section>

          <div className="sticky bottom-0 -mx-2 grid gap-1 border-t border-line bg-bg px-2 py-3">
            <button type="button" className="btn btn-primary w-fit" disabled={!toImport} onClick={confirm}>
              {toImport ? `Import ${toImport} ${toImport === 1 ? "flight" : "flights"}` : "Nothing to import"}
            </button>
            <p className="text-xs text-muted">Trips get flights only; add stays and activities after. Booking refs are imported and stay hidden.</p>
          </div>
        </>
      )}
    </div>
  );
}

function Count({ label, value, warn = false }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-xl bg-sunk px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`font-display text-2xl font-bold tabular-nums ${warn ? "text-warn" : ""}`}>{value}</dd>
    </div>
  );
}
