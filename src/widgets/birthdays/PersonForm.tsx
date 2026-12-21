"use client";

import { useId, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "@/components/icons";
import type { PersonInput, PersonWithId } from "@/lib/birthdayModel";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeap = (y: number) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);

/** Add or edit someone: name, birthday (year optional), phones, email, note, favourite. Anyone, a contact or not. */
export function PersonForm({ person, thisYear, onSave }: { person?: PersonWithId; thisYear: number; onSave: (v: PersonInput) => void }) {
  const id = useId();
  const [name, setName] = useState(person?.name ?? "");
  const [month, setMonth] = useState(person ? String(person.birthday.month) : "");
  const [day, setDay] = useState(person ? String(person.birthday.day) : "");
  const [year, setYear] = useState(person?.birthday.year ? String(person.birthday.year) : "");
  const [phones, setPhones] = useState(person?.phones.length ? person.phones.map((p) => ({ ...p })) : [{ number: "" }]);
  const [email, setEmail] = useState(person?.email ?? "");
  const [note, setNote] = useState(person?.note ?? "");
  const [fav, setFav] = useState(!!person?.fav);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string, string> = {};
    const m = +month;
    const d = +day;
    const y = year.trim() ? +year : undefined;
    if (!name.trim()) err.name = "Enter a name.";
    if (!m) err.month = "Choose a month.";
    if (!d) err.day = "Choose a day.";
    else if (m && d > DAYS_IN[m - 1]) err.day = `${MONTHS[m - 1]} has ${DAYS_IN[m - 1]} days.`;
    if (y !== undefined && (!Number.isInteger(y) || y < 1900 || y > thisYear)) err.year = `Enter a year from 1900 to ${thisYear}, or leave it empty.`;
    else if (y && m === 2 && d === 29 && !isLeap(y)) err.day = `${y} had no February 29.`;
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) err.email = "Enter an email like name@example.com.";
    setErrors(err);
    if (Object.keys(err).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    onSave({ name, birthday: y ? { month: m, day: d, year: y } : { month: m, day: d }, phones: phones.filter((p) => p.number.trim()), email, note, fav });
  }

  const err = (k: string) =>
    errors[k] && (
      <p id={`${id}-${k}-err`} className="text-sm font-medium text-danger">
        {errors[k]}
      </p>
    );
  const invalid = (k: string) => (errors[k] ? { "aria-invalid": true as const, "aria-describedby": `${id}-${k}-err` } : {});

  return (
    <form ref={form} className="grid gap-5 px-2 pb-6" onSubmit={submit} noValidate data-person-form>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-name`} className="font-medium">
          Name
        </label>
        <input id={`${id}-name`} className="field" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" {...invalid("name")} />
        {err("name")}
      </div>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 font-medium">Birthday</legend>
        <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.2fr)] gap-2">
          <div className="grid gap-1">
            <label htmlFor={`${id}-month`} className="text-sm text-muted">
              Month
            </label>
            <select id={`${id}-month`} className="field" value={month} onChange={(e) => setMonth(e.target.value)} {...invalid("month")}>
              <option value="">Month</option>
              {MONTHS.map((n, i) => (
                <option key={n} value={i + 1}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${id}-day`} className="text-sm text-muted">
              Day
            </label>
            <select id={`${id}-day`} className="field" value={day} onChange={(e) => setDay(e.target.value)} {...invalid("day")}>
              <option value="">Day</option>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${id}-year`} className="text-sm text-muted">
              Year (optional)
            </label>
            <input id={`${id}-year`} className="field" inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} {...invalid("year")} />
          </div>
        </div>
        {err("month")}
        {err("day")}
        {err("year")}
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 font-medium">Phone numbers</legend>
        {phones.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              className="field min-w-0 flex-1"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              aria-label={phones.length > 1 ? `Phone number ${i + 1}` : "Phone number"}
              value={p.number}
              onChange={(e) => setPhones((list) => list.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)))}
            />
            {phones.length > 1 && (
              <button type="button" className="icon-btn" aria-label={`Remove phone number ${i + 1}`} onClick={() => setPhones((list) => list.filter((_, j) => j !== i))}>
                <MinusIcon width={18} height={18} />
              </button>
            )}
          </div>
        ))}
        <div>
          <button type="button" className="btn-ghost inline-flex min-h-11 items-center gap-1.5" onClick={() => setPhones((list) => [...list, { number: "" }])}>
            <PlusIcon width={18} height={18} /> Add another number
          </button>
        </div>
      </fieldset>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-email`} className="font-medium">
          Email <span className="font-normal text-muted">(optional)</span>
        </label>
        <input id={`${id}-email`} className="field" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} {...invalid("email")} />
        {err("email")}
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-note`} className="font-medium">
          Note <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea id={`${id}-note`} className="field min-h-20" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <input type="checkbox" className="size-4 accent-accent" checked={fav} onChange={(e) => setFav(e.target.checked)} />
        <span className="font-medium">Favourite</span>
      </label>
      <div>
        <button type="submit" className="btn btn-primary min-h-11">
          {person ? "Save" : "Add birthday"}
        </button>
      </div>
    </form>
  );
}
