"use client";

import { useId, useState, type FormEvent } from "react";
import { CityField } from "@/components/CityField";
import { CloseIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { datePart, newId, timePart, type Contact, type Place, type Stop, type StopType } from "@/lib/trips";
import { STOP_TYPES } from "./stopTypes";

const LABELS: Record<StopType, { start: string; end: string; title: string }> = {
  flight: { start: "Departs", end: "Arrives", title: "e.g. Lisbon → Porto (optional)" },
  stay: { start: "Check-in", end: "Check-out", title: "e.g. Hotel name" },
  activity: { start: "Starts", end: "Ends", title: "e.g. Zip-lining tour" },
};

const join = (date: string, time: string) => (date ? (time ? `${date}T${time}` : date) : "");
const code = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);

interface Props {
  stop?: Stop;
  onSave: (stop: Stop) => void;
  onDelete?: () => void;
}

/** Add or edit one stop. Mounted fresh per stop (keyed by the caller). */
export function StopForm({ stop, onSave, onDelete }: Props) {
  const id = useId();
  const [type, setType] = useState<StopType>(stop?.type ?? "activity");
  const [title, setTitle] = useState(stop?.title ?? "");
  const [from, setFrom] = useState(stop?.from ?? "");
  const [to, setTo] = useState(stop?.to ?? "");
  const [fromPlace, setFromPlace] = useState<Place | null>(stop?.fromPlace ?? null);
  const [place, setPlace] = useState<Place | null>(stop?.place ?? null);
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

  function submit(e: FormEvent) {
    e.preventDefault();
    const start = join(startDate, startTime);
    // A flight's arrival time defaults to the departure day.
    const end = join(endDate || (flight && endTime ? startDate : ""), endTime);
    if (!title.trim() && !(flight && (from || to))) return setError(flight ? "Add airport codes or a title." : "Add a title.");
    if ((startTime && !startDate) || (endTime && !endDate && !flight)) return setError("Add a date for each time.");
    if (flight && ((from && from.length !== 3) || (to && to.length !== 3))) return setError("Airport codes have 3 letters.");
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
      place,
      ...(flight
        ? {
            from,
            to,
            fromPlace,
            flightNumber: opt(flightNumber),
            airline: opt(airline),
            fromTerminal: opt(fromTerminal),
            toTerminal: opt(toTerminal),
            trackerUrl: opt(trackerUrl),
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
        <div className="grid grid-cols-[5.5rem_1fr] items-start gap-x-2 gap-y-3">
          <Field id={`${id}-from`} label="From">
            <input
              id={`${id}-from`}
              className="field font-mono uppercase"
              placeholder="YYZ"
              inputMode="text"
              autoCapitalize="characters"
              value={from}
              onChange={(e) => setFrom(code(e.target.value))}
            />
          </Field>
          <CityField label="Departure city" value={fromPlace} onChange={setFromPlace} />
          <Field id={`${id}-to`} label="To">
            <input
              id={`${id}-to`}
              className="field font-mono uppercase"
              placeholder="SJO"
              autoCapitalize="characters"
              value={to}
              onChange={(e) => setTo(code(e.target.value))}
            />
          </Field>
          <CityField label="Arrival city" value={place} onChange={setPlace} hint="Used for the weather." />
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

      <DateTime id={`${id}-start`} label={`${labels.start} (local time)`} date={startDate} time={startTime} onDate={setStartDate} onTime={setStartTime} />
      <DateTime
        id={`${id}-end`}
        label={`${labels.end} (local time, optional)`}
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

interface DateTimeProps {
  id: string;
  label: string;
  date: string;
  time: string;
  onDate: (v: string) => void;
  onTime: (v: string) => void;
  min?: string;
}

function DateTime({ id, label, date, time, onDate, onTime, min }: DateTimeProps) {
  return (
    <fieldset className="grid gap-1">
      <legend className="label mb-1">{label}</legend>
      <div className="grid grid-cols-[1fr_9.5rem] gap-2">
        <input id={id} type="date" aria-label={`${label} date`} className="field" value={date} min={min || undefined} onChange={(e) => onDate(e.target.value)} />
        <input type="time" aria-label={`${label} time`} className="field" value={time} onChange={(e) => onTime(e.target.value)} />
      </div>
    </fieldset>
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
