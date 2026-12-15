"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CopyIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { daysBetween } from "@/lib/useNow";
import { toTripFile } from "@/lib/tripFile";
import { countdown, formatDay, formatRange, groupByDay, newId, tripDates, tripPhase, useTrips, type Trip } from "@/lib/trips";
import { TripList } from "./TripList";
import { TripPhoto } from "./TripPhoto";
import { ImportTrip } from "./ImportTrip";
import { FlightyImport } from "./FlightyImport";
import { updateStored } from "@/lib/store";
import { StopForm } from "./StopForm";
import { lastArrival } from "@/lib/airports";
import { TripForm } from "./TripForm";
import { StopRow } from "./StopRow";

export type TripSub =
  | { kind: "stop"; stopId?: string }
  | { kind: "trip"; isNew?: boolean }
  | { kind: "import" }
  | { kind: "flighty" }
  | { kind: "export"; json: string }
  | null;

interface Props {
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  /** The trip shown; null = the trips list. */
  tripId: string | null;
  onTripId: (id: string | null) => void;
  sub: TripSub;
  onSub: (sub: TripSub) => void;
  today: string;
  /** After a confirmed delete: the trip and where it was, for Undo. */
  onDeleted: (trip: Trip, index: number) => void;
}

/**
 * The trip focus view. Main view: the trips list, or one trip's itinerary (Back returns to the list).
 * Sub-views slide over it: new / edit trip, add / edit stop, import, export.
 */
export function TripPanel({ open, onClose, returnFocusRef, tripId, onTripId, sub, onSub, today, onDeleted }: Props) {
  const { trips, saveTrip, deleteTrip, saveStop, deleteStop } = useTrips();
  const [confirming, setConfirming] = useState<Trip | null>(null);
  const trip = trips.find((t) => t.id === tripId) ?? null;
  const headerBackRef = useRef<HTMLButtonElement>(null);
  const shownId = trip?.id ?? null;
  const prevId = useRef(shownId);

  // List -> trip: focus Back. Trip -> list: focus the row of the trip just left.
  useEffect(() => {
    const was = prevId.current;
    prevId.current = shownId;
    if (!open || sub || was === shownId) return;
    if (shownId) headerBackRef.current?.focus();
    else if (was) document.querySelector<HTMLElement>(`[data-trip-id="${was}"]`)?.focus();
  }, [shownId, open, sub]);
  const back = () => onSub(null);
  const [exportNote, setExportNote] = useState("");

  const [withRefs, setWithRefs] = useState(false);
  async function exportTrip(t: Trip) {
    const json = JSON.stringify(toTripFile(t, { bookingRefs: withRefs }), null, 2);
    try {
      await navigator.clipboard.writeText(json);
      setExportNote("Copied the trip as JSON.");
      setTimeout(() => setExportNote(""), 4000);
    } catch {
      onSub({ kind: "export", json }); // clipboard blocked: show it to copy by hand
    }
  }

  let subView: SubView | null = null;
  if (sub?.kind === "trip" && (sub.isNew || trip)) {
    subView = sub.isNew
      ? {
          key: "trip:new",
          title: "New trip",
          content: (
            <TripForm
              onSave={(title) => {
                const created: Trip = { id: newId(), title, stops: [] };
                saveTrip(created);
                onTripId(created.id);
                onSub({ kind: "stop" }); // straight on to the first stop (Flight selected)
              }}
            />
          ),
        }
      : {
          key: `trip:${trip!.id}`,
          title: "Edit trip",
          content: (
            <TripForm
              key={trip!.id}
              trip={trip!}
              onSave={(title) => {
                saveTrip({ ...trip!, title });
                back();
              }}
              onDelete={() => setConfirming(trip)}
            />
          ),
        };
  } else if (sub?.kind === "import") {
    subView = {
      key: "import",
      title: "Import trip",
      content: (
        <ImportTrip
          trips={trips}
          onImport={(imported, replaceId) => {
            const saved = replaceId ? { ...imported, id: replaceId } : imported;
            saveTrip(saved);
            onTripId(saved.id);
            back();
          }}
        />
      ),
    };
  } else if (sub?.kind === "flighty") {
    subView = {
      key: "flighty",
      title: "Import from Flighty",
      content: (
        <FlightyImport
          trips={trips}
          onConfirm={(apply, summary) => {
            // From the latest saved trips (or the legacy single trip, as the list shows it).
            updateStored<Trip[]>("trips", (v) => apply(v ?? trips));
            setExportNote(summary);
            setTimeout(() => setExportNote(""), 6000);
            onTripId(null);
            back();
          }}
        />
      ),
    };
  } else if (sub?.kind === "export") {
    subView = {
      key: "export",
      title: "Export trip",
      content: (
        <div className="grid gap-2 px-2">
          <p className="text-sm text-muted">Copying wasn&apos;t allowed here. Select the JSON below and copy it.</p>
          <textarea
            readOnly
            aria-label="Trip JSON"
            className="field min-h-80 font-mono text-xs"
            value={sub.json}
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
      ),
    };
  } else if (sub?.kind === "stop" && trip) {
    const stop = trip.stops.find((s) => s.id === sub.stopId);
    subView = {
      key: `stop:${stop?.id ?? "new"}`,
      title: stop ? "Edit stop" : "Add a stop",
      content: (
        <StopForm
          key={stop?.id ?? "new"}
          stop={stop}
          prevArrival={stop ? undefined : lastArrival(trip)}
          onSave={(s) => {
            saveStop(trip.id, s);
            back();
          }}
          onDelete={stop && (() => (deleteStop(trip.id, stop.id), back()))}
        />
      ),
    };
  }

  return (
    <>
      <SlidePanel
        open={open}
        onClose={onClose}
        title={trip?.title ?? "Trips"}
        back={trip ? { label: "All trips", onClick: () => onTripId(null) } : undefined}
        backButtonRef={headerBackRef}
        mainKey={trip ? `trip:${trip.id}` : "list"}
        closeLabel="Close trip"
        returnFocusRef={returnFocusRef}
        sub={subView}
        onBack={back}
        size="md"
      >
        {trip ? (
          <div className="grid gap-4 px-2">
            <TripPhoto trip={trip} today={today} />
            <Summary trip={trip} today={today} />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-primary inline-flex items-center gap-1.5" onClick={() => onSub({ kind: "stop" })}>
                <PlusIcon width={18} height={18} /> Add stop
              </button>
              <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => onSub({ kind: "trip" })}>
                <PencilIcon width={18} height={18} /> Edit trip
              </button>
              <button type="button" className="btn-ghost inline-flex min-h-11 items-center gap-1.5" onClick={() => exportTrip(trip)}>
                <CopyIcon width={18} height={18} /> Export trip
              </button>
              {trip.stops.some((s) => s.pnr) && (
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-accent" checked={withRefs} onChange={(e) => setWithRefs(e.target.checked)} />
                  Include booking refs
                </label>
              )}
            </div>
            <p role="status" className="-mt-2 text-sm text-good empty:hidden">
              {exportNote}
            </p>
            <Itinerary trip={trip} today={today} onEdit={(stopId) => onSub({ kind: "stop", stopId })} />
            <div className="mt-4 border-t border-line pt-4">
              <button type="button" className="btn btn-destructive" onClick={() => setConfirming(trip)}>
                <TrashIcon width={18} height={18} className="text-warn" /> Delete trip
              </button>
            </div>
          </div>
        ) : (
          <TripList
            trips={trips}
            today={today}
            onOpen={onTripId}
            onNew={() => onSub({ kind: "trip", isNew: true })}
            onImport={() => onSub({ kind: "import" })}
            onFlighty={() => onSub({ kind: "flighty" })}
            note={exportNote}
          />
        )}
      </SlidePanel>
      <ConfirmDialog
        open={!!confirming}
        title={`Delete ${confirming?.title ?? "this trip"}?`}
        body="This removes all its stops and can't be undone."
        confirmLabel="Delete trip"
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          const t = confirming!;
          const index = trips.findIndex((x) => x.id === t.id);
          setConfirming(null);
          deleteTrip(t.id); // through useStored, so it syncs to user_data and other devices
          onTripId(null);
          onSub(null);
          onClose();
          onDeleted(t, index);
        }}
      />
    </>
  );
}

function Summary({ trip, today }: { trip: Trip; today: string }) {
  const dates = tripDates(trip);
  const status = countdown(trip, today) ?? (tripPhase(trip, today) === "past" ? "Finished" : null);
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl bg-sunk px-3 py-2.5">
      <span>{dates ? formatRange(dates.start, dates.end) : "No dates yet"}</span>
      {status && <span className="font-medium text-accent">{status}</span>}
    </div>
  );
}

function Itinerary({ trip, today, onEdit }: { trip: Trip; today: string; onEdit: (stopId: string) => void }) {
  const groups = groupByDay(trip);
  const dates = tripDates(trip);
  if (!groups.length) return <p className="text-muted">No stops yet. Add your first flight, stay or activity.</p>;

  return (
    <ol className="grid gap-5" aria-label="Itinerary">
      {groups.map(({ day, stops }) => {
        const isToday = day === today;
        return (
          <li key={day || "unscheduled"} className={day && day < today ? "opacity-60" : ""}>
            <h4 className="flex items-center gap-2 px-1">
              <span className="font-display font-bold">{day ? formatDay(day, { weekday: "long" }) : "Not scheduled yet"}</span>
              {day && dates && <span className="label">Day {daysBetween(dates.start, day) + 1}</span>}
              {isToday && <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink">Today</span>}
            </h4>
            <ul className="mt-1.5 grid gap-1">
              {stops.map((stop) => (
                <li key={stop.id}>
                  <StopRow stop={stop} onEdit={() => onEdit(stop.id)} />
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
