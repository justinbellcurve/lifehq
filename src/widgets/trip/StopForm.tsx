"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AirportField } from "@/components/AirportField";
import { CityField } from "@/components/CityField";
import { DateTimeField } from "@/components/DateTimeField";
import { CloseIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { airportPlace, findAirport, loadAirports, nearestAirport, unmatchedAirports, useHomeAirports } from "@/lib/airports";
import { IMPORTED_FLIGHT_FIELDS, datePart, newId, timePart, type Contact, type Place, type Stop, type StopType } from "@/lib/trips";
import { STOP_TYPES } from "./stopTypes";

const LABELS: Record<StopType, { start: string; end: string; title: string }> = {
  flight: { start: "Departs", end: "Arrives", title: "e.g. Lisbon → Porto (optional)" },
  stay: { start: "Check-in", end: "Check-out", title: "e.g. Hotel name" },
  activity: { start: "Starts", end: "Ends", title: "e.g. Zip-lining tour" },
};

const join = (date: string, time: string) => (date ? (time ? `${date}T${time}` : date) : "");

interface Props {
  stop?: Stop;
  /** New stops: the trip's last arrival airport, the default From. */
  prevArrival?: Place | null;
  onSave: (stop: Stop) => void;
  onDelete?: () => void;
}

/** Add or edit one stop. Mounted fresh per stop (keyed by the caller). New stops start on Flight. */
export function StopForm({ stop, prevArrival, onSave, onDelete }: Props) {
  const id = useId();
  const home = useHomeAirports();
  const [type, setType] = useState<StopType>(stop?.type ?? "flight");
  const [title, setTitle] = useState(stop?.title ?? "");
  // Flights: each side is a chosen airport, or (old/imported data the app couldn't match) the saved
  // code + city, kept as-is until the field is edited.
  const unmatched = stop ? unmatchedAirports(stop) : { from: false, to: false };
  const wasFlight = stop?.type === "flight";
  const [fromAirport, setFromAirport] = useState<Place | null>(() =>
    stop ? (wasFlight && !unmatched.from ? (stop.fromPlace ?? null) : null) : (prevArrival ?? home.places?.[0] ?? null),
  );
  const [toAirport, setToAirport] = useState<Place | null>(wasFlight && !unmatched.to ? (stop?.place ?? null) : null);
  const [fromQuery, setFromQuery] = useState(unmatched.from ? (stop?.from ?? "") : "");
  const [toQuery, setToQuery] = useState(unmatched.to ? (stop?.to ?? "") : "");
  const [keepFrom, setKeepFrom] = useState(unmatched.from);
  const [keepTo, setKeepTo] = useState(unmatched.to);
  const [place, setPlace] = useState<Place | null>(stop && !wasFlight ? stop.place : null);
  const [startDate, setStartDate] = useState(datePart(stop?.start ?? ""));
  const [startTime, setStartTime] = useState(timePart(stop?.start ?? ""));
  const [endDate, setEndDate] = useState(datePart(stop?.end ?? ""));
  const [endTime, setEndTime] = useState(timePart(stop?.end ?? ""));
  const [notes, setNotes] = useState(stop?.notes ?? "");
  const [flightNumber, setFlightNumber] = useState(stop?.flightNumber ?? "");
  const [airline, setAirline] = useState(stop?.airline ?? "");
  const [fromTerminal, setFromTerminal] = useState(stop?.fromTerminal ?? "");
  const [toTerminal, setToTerminal] = useState(stop?.toTerminal ?? "");
  const [trackerUrl, setTrackerUrl] = useState(stop?.trackerUrl ?? "");
  const [address, setAddress] = useState(stop?.address ?? "");
  const [contacts, setContacts] = useState<Contact[]>(stop?.contacts ?? []);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const flight = type === "flight";
  const labels = LABELS[type];

  // From: "Use my location" picks the nearest airport. Only a tap asks for permission; if it was
  // already granted, a new trip's first flight starts from the nearest airport without asking.
  const fromTouched = useRef(false);
  const [locating, setLocating] = useState<"busy" | "denied" | "failed" | null>(null);
  function locate(manual: boolean) {
    if (!("geolocation" in navigator)) return manual && setLocating("failed");
    if (manual) setLocating("busy");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const a = nearestAirport(await loadAirports(), coords.latitude, coords.longitude);
          if (a && (manual || !fromTouched.current)) {
            setFromAirport(airportPlace(a));
            setFromQuery("");
            setKeepFrom(false);
          }
          setLocating(null);
        } catch {
          if (manual) setLocating("failed");
        }
      },
      (e) => manual && setLocating(e.code === e.PERMISSION_DENIED ? "denied" : "failed"),
      // A tap wants where you are now; the automatic default can use a recent fix.
      { maximumAge: manual ? 0 : 30 * 60_000, timeout: 15_000 },
    );
  }
  const firstFlight = !stop && !prevArrival;
  useEffect(() => {
    if (!firstFlight) return;
    // Default From: the first home airport (looked up when it's only a code), unless location wins.
    if (!home.places?.[0] && home.codes[0])
      loadAirports()
        .then((list) => {
          const a = findAirport(list, home.codes[0]);
          if (a) setFromAirport((cur) => cur ?? airportPlace(a));
        })
        .catch(() => {});
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => p.state === "granted" && locate(false))
      .catch(() => {});
    // Once, when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const start = join(startDate, startTime);
    // A flight's arrival time defaults to the departure day.
    const end = join(endDate || (flight && endTime ? startDate : ""), endTime);
    // Typed text that isn't a chosen airport can't be saved as one.
    if (flight && !fromAirport && !keepFrom && fromQuery.trim()) return setError("Choose the From airport from the list.");
    if (flight && !toAirport && !keepTo && toQuery.trim()) return setError("Choose the To airport from the list.");
    const fromSide = fromAirport ? { code: fromAirport.iata, place: fromAirport } : keepFrom ? { code: stop?.from, place: stop?.fromPlace } : null;
    const toSide = toAirport ? { code: toAirport.iata, place: toAirport } : keepTo ? { code: stop?.to, place: stop?.place } : null;
    if (!title.trim() && !(flight && (fromSide || toSide))) return setError(flight ? "Choose the airports or add a title." : "Add a title.");
    if ((startTime && !startDate) || (endTime && !endDate && !flight)) return setError("Add a date for each time.");
    if (end && start && end < start) return setError(`${labels.end} can't be before ${labels.start.toLowerCase()}.`);
    if (flight && trackerUrl.trim() && !/^https:\/\/\S+$/.test(trackerUrl.trim())) return setError("The tracking link must start with https://.");
    const people = contacts.map((c) => ({ ...c, name: c.name.trim(), phone: c.phone.trim(), note: c.note?.trim() || undefined }));
    if (!flight && people.some((c) => !c.name || !/\d/.test(c.phone))) return setError("Each contact needs a name and a phone number.");
    const opt = (v: string) => v.trim() || undefined;
    onSave({
      id: stop?.id ?? newId(),
      type,
      title: title.trim(),
      start,
      end: end || undefined,
      // UTC offsets come from imports; keep them while the times stay set.
      startOffset: start.length > 10 ? stop?.startOffset : undefined,
      endOffset: end.length > 10 ? stop?.endOffset : undefined,
      notes: opt(notes),
      place: flight ? (toSide?.place ?? null) : place,
      ...(flight
        ? {
            from: fromSide?.code ?? "",
            to: toSide?.code ?? "",
            fromPlace: fromSide?.place ?? null,
            flightNumber: opt(flightNumber),
            airline: opt(airline),
            fromTerminal: opt(fromTerminal),
            toTerminal: opt(toTerminal),
            trackerUrl: opt(trackerUrl),
            // Imported details (gates, actual times, aircraft, booking ref…) aren't edited here: keep them.
            ...(stop?.type === "flight" && Object.fromEntries(IMPORTED_FLIGHT_FIELDS.map((k) => [k, stop[k]]).filter(([, v]) => v !== undefined))),
          }
        : { address: opt(address), contacts: people.length ? people : undefined }),
    });
  }

  return (
    <form className="grid gap-4 px-2" onSubmit={submit} noValidate>
      <fieldset className="grid grid-cols-3 gap-1 rounded-xl bg-sunk p-1">
        <legend className="sr-only">Type</legend>
        {STOP_TYPES.map(({ type: t, label, Icon }) => (
          <label
            key={t}
            className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-muted has-checked:bg-bg has-checked:text-ink has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-accent"
          >
            <input type="radio" name={`${id}-type`} className="sr-only" checked={type === t} onChange={() => setType(t)} />
            <Icon width={18} height={18} />
            {label}
          </label>
        ))}
      </fieldset>

      {flight && (
        <div className="grid gap-3">
          <AirportField
            label="From"
            value={fromAirport}
            onChange={(a) => {
              fromTouched.current = true;
              setFromAirport(a);
              setKeepFrom(false);
            }}
            query={fromQuery}
            onQuery={(q) => {
              fromTouched.current = true;
              setFromQuery(q);
              setKeepFrom(false);
            }}
            warning={keepFrom && <Unmatched code={stop?.from} />}
          >
            <div className="flex flex-wrap items-center gap-x-3">
              <button
                type="button"
                className="btn-ghost -ml-2 inline-flex min-h-11 items-center px-2 text-sm font-medium"
                disabled={locating === "busy"}
                onClick={() => {
                  fromTouched.current = true;
                  locate(true);
                }}
              >
                Use my location
              </button>
              <span className="text-sm text-muted" aria-live="polite">
                {locating === "busy"
                  ? "Finding the nearest airport…"
                  : locating === "denied"
                    ? "Location is off for this site."
                    : locating === "failed"
                      ? "Couldn't get your location."
                      : ""}
              </span>
            </div>
          </AirportField>
          <AirportField
            label="To"
            value={toAirport}
            onChange={(a) => {
              setToAirport(a);
              setKeepTo(false);
            }}
            query={toQuery}
            onQuery={(q) => {
              setToQuery(q);
              setKeepTo(false);
            }}
            warning={keepTo && <Unmatched code={stop?.to} />}
            hint="Its city is used for the weather and photo."
          />
        </div>
      )}

      <Field id={`${id}-title`} label="Title">
        <input id={`${id}-title`} className="field" placeholder={labels.title} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>

      {flight && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-3">
          <Field id={`${id}-num`} label="Flight number">
            <input id={`${id}-num`} className="field" placeholder="AC 123" value={flightNumber} onChange={(e) => setFlightNumber(e.target.value)} />
          </Field>
          <Field id={`${id}-airline`} label="Airline">
            <input id={`${id}-airline`} className="field" value={airline} onChange={(e) => setAirline(e.target.value)} />
          </Field>
          <Field id={`${id}-fromterm`} label="Departure terminal">
            <input id={`${id}-fromterm`} className="field" value={fromTerminal} onChange={(e) => setFromTerminal(e.target.value)} />
          </Field>
          <Field id={`${id}-toterm`} label="Arrival terminal">
            <input id={`${id}-toterm`} className="field" value={toTerminal} onChange={(e) => setToTerminal(e.target.value)} />
          </Field>
          <div className="col-span-2">
            <Field id={`${id}-tracker`} label="Live tracking link">
              <input
                id={`${id}-tracker`}
                type="url"
                inputMode="url"
                className="field"
                placeholder="https://…"
                value={trackerUrl}
                onChange={(e) => setTrackerUrl(e.target.value)}
              />
            </Field>
          </div>
        </div>
      )}

      <DateTimeField
        id={`${id}-start`}
        legend={`${labels.start} (local time)`}
        date={startDate}
        time={startTime}
        onDate={setStartDate}
        onTime={setStartTime}
      />
      <DateTimeField
        id={`${id}-end`}
        legend={`${labels.end} (local time, optional)`}
        date={endDate}
        time={endTime}
        onDate={setEndDate}
        onTime={setEndTime}
        min={startDate}
      />

      {!flight && (
        <>
          <CityField label="City" value={place} onChange={setPlace} hint="Used for the weather." />
          <Field id={`${id}-address`} label="Address">
            <input id={`${id}-address`} className="field" value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <Contacts contacts={contacts} onChange={setContacts} />
        </>
      )}

      <Field id={`${id}-notes`} label="Notes">
        <textarea
          id={`${id}-notes`}
          className="field min-h-20 resize-y"
          placeholder="Confirmation number, address, what to bring…"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>

      <p role="alert" className="text-sm text-warn empty:hidden">
        {error}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary">
          {stop ? "Save stop" : "Add stop"}
        </button>
        {onDelete &&
          (confirmDelete ? (
            <>
              <button type="button" className="btn ml-auto border-warn text-warn" onClick={onDelete}>
                Delete stop
              </button>
              <button type="button" className="btn-ghost" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
            </>
          ) : (
            <button type="button" className="btn-ghost ml-auto inline-flex items-center gap-1.5" onClick={() => setConfirmDelete(true)}>
              <TrashIcon width={18} height={18} /> Delete…
            </button>
          ))}
      </div>
    </form>
  );
}

/** A saved code the airport list doesn't know: kept until fixed. */
function Unmatched({ code }: { code?: string }) {
  return (
    <>
      {code ? <>&ldquo;{code}&rdquo; isn&apos;t a known airport.</> : "No airport chosen."} Choose one to fix it.
    </>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}

function Contacts({ contacts, onChange }: { contacts: Contact[]; onChange: (c: Contact[]) => void }) {
  const id = useId();
  const update = (i: number, patch: Partial<Contact>) => onChange(contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <fieldset className="grid gap-2">
      <legend className="label mb-1">Contacts</legend>
      {contacts.map((c, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 rounded-xl bg-sunk p-2">
          <div className="grid gap-2">
            <input aria-label={`Contact ${i + 1} name`} className="field bg-bg" placeholder="Name" value={c.name} onChange={(e) => update(i, { name: e.target.value })} />
            <div className="grid grid-cols-[1fr_7.5rem] gap-2">
              <input
                aria-label={`Contact ${i + 1} phone`}
                type="tel"
                className="field bg-bg"
                placeholder="+1 416 555 0100"
                value={c.phone}
                onChange={(e) => update(i, { phone: e.target.value })}
              />
              <input
                aria-label={`Contact ${i + 1} note`}
                className="field bg-bg"
                placeholder="WhatsApp"
                list={`${id}-notes`}
                value={c.note ?? ""}
                onChange={(e) => update(i, { note: e.target.value })}
              />
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label={`Remove contact ${c.name || i + 1}`} onClick={() => onChange(contacts.filter((_, j) => j !== i))}>
            <CloseIcon width={18} height={18} />
          </button>
        </div>
      ))}
      <datalist id={`${id}-notes`}>
        <option value="WhatsApp" />
      </datalist>
      <button type="button" className="btn-ghost inline-flex min-h-11 w-fit items-center gap-1.5" onClick={() => onChange([...contacts, { name: "", phone: "" }])}>
        <PlusIcon width={18} height={18} /> Add contact
      </button>
      <p className="text-xs text-muted">Note &ldquo;WhatsApp&rdquo; to get a WhatsApp link.</p>
    </fieldset>
  );
}
