"use client";

import { useState, type RefObject } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CopyIcon, PencilIcon, PlusIcon, TrashIcon, UploadIcon } from "@/components/icons";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { daysBetween } from "@/lib/useNow";
import { toTripFile } from "@/lib/tripFile";
import { countdown, formatDay, formatRange, groupByDay, newId, tripDates, tripPhase, useTrips, type Trip } from "@/lib/trips";
import { ImportTrip } from "./ImportTrip";
import { StopForm } from "./StopForm";
import { TripForm } from "./TripForm";
import { StopRow } from "./StopRow";

export type TripSub =
  | { kind: "stop"; stopId?: string }
  | { kind: "trip"; isNew?: boolean }
  | { kind: "import" }
  | { kind: "export"; json: string }
  | null;

interface Props {
  open: boolean;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  tripId: string | null;
  onTripId: (id: string | null) => void;
  sub: TripSub;
  onSub: (sub: TripSub) => void;
  today: string;
  /** After a confirmed delete: the trip and where it was, for Undo. */
  onDeleted: (trip: Trip, index: number) => void;
}

/** The trip focus view: full itinerary by day, with add / edit / delete for stops and trips. */
export function TripPanel({ open, onClose, returnFocusRef, tripId, onTripId, sub, onSub, today, onDeleted }: Props) {
  const { trips, saveTrip, deleteTrip, saveStop, deleteStop } = useTrips();
  const [confirming, setConfirming] = useState<Trip | null>(null);
  const trip = trips.find((t) => t.id === tripId) ?? null;
  const back = () => onSub(null);
  const [exportNote, setExportNote] = useState("");

  async function exportTrip(t: Trip) {
    const json = JSON.stringify(toTripFile(t), null, 2);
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
                back();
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
        closeLabel="Close trip"
        returnFocusRef={returnFocusRef}
        sub={subView}
        onBack={back}
        size="md"
      >
        <div className="grid gap-4 px-2">
          {trips.length > 1 && (
            <div className="grid gap-1">
              <label htmlFor="trip-picker" className="label">
                Trip
              </label>
              <select id="trip-picker" className="field" value={trip?.id ?? ""} onChange={(e) => onTripId(e.target.value)}>
                {trips.map((t) => {
                  const d = tripDates(t);
                  const phase = tripPhase(t, today);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.title}
                      {d ? ` · ${formatDay(d.start, { weekday: undefined })}` : ""}
                      {phase === "past" ? " (past)" : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {trip ? (
            <>
              <Summary trip={trip} today={today} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary inline-flex items-center gap-1.5" onClick={() => onSub({ kind: "stop" })}>
                  <PlusIcon width={18} height={18} /> Add stop
                </button>
                <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => onSub({ kind: "trip" })}>
                  <PencilIcon width={18} height={18} /> Edit trip
                </button>
                <button type="button" className="btn-ghost ml-auto" onClick={() => onSub({ kind: "trip", isNew: true })}>
                  New trip
                </button>
              </div>
              <div className="-mt-2 flex flex-wrap items-center gap-x-1 gap-y-1">
                <button type="button" className="btn-ghost inline-flex min-h-11 items-center gap-1.5" onClick={() => onSub({ kind: "import" })}>
                  <UploadIcon width={18} height={18} /> Import trip
                </button>
                <button type="button" className="btn-ghost inline-flex min-h-11 items-center gap-1.5" onClick={() => exportTrip(trip)}>
                  <CopyIcon width={18} height={18} /> Export trip
                </button>
                <span role="status" className="text-sm text-good">
                  {exportNote}
                </span>
              </div>
              <Itinerary trip={trip} today={today} onEdit={(stopId) => onSub({ kind: "stop", stopId })} />
              <div className="mt-4 border-t border-line pt-4">
                <button type="button" className="btn btn-destructive" onClick={() => setConfirming(trip)}>
                  <TrashIcon width={18} height={18} className="text-warn" /> Delete trip
                </button>
              </div>
            </>
          ) : (
            <div className="grid justify-items-start gap-3 py-4">
              <p className="text-muted">No trips yet. Name one, then add flights, stays and activities.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" onClick={() => onSub({ kind: "trip", isNew: true })}>
                  Plan a trip
                </button>
                <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => onSub({ kind: "import" })}>
                  <UploadIcon width={18} height={18} /> Import trip
                </button>
              </div>
            </div>
          )}
        </div>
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
