/*
 * Birthdays: people, their next and last birthdays, the card's sections, import matching and the
 * favourites' alert. Pure (tested in birthdays.test.ts).
 *
 * Synced keys:
 *   birthdays:people       { v: 1, items: { [id]: Person | Removed } }    merged per person (itemMap.ts)
 *   notifications.birthdays { v: 1, favourites: { on: false, push: true } } last write wins
 *   alerts:birthdays       { v: 1, dismissed: { [alertId]: at } }          last write wins, pruned after 2 days
 *
 * Dates are calendar dates in the profile time zone (never the 3 a.m. LifeHQ day): at 12:30 a.m. on
 * someone's birthday it's "Today". Feb 29 birthdays fall on Feb 28 in other years, on the card and for
 * the alert. A deleted person leaves a marker for a year holding only hashes of their UID and of
 * name + birthday, so a re-import can recognise them ("Previously removed") without keeping their name.
 */
import { readItems, type Items, type Stamped } from "./itemMap.ts";
import type { Birthday, ContactCard, Phone } from "./vcard.ts";
import { addDays, daysFrom, instantAt, wallIn } from "./zoneTime.ts";

export const BIRTHDAYS_PREFIX = "birthdays:";
export const PEOPLE_KEY = "birthdays:people";

/** Fields a hand edit protects from a re-import. */
export type Field = "name" | "birthday" | "phones" | "email";

export interface Person extends Stamped {
  name: string;
  birthday: Birthday;
  phones: Phone[];
  email?: string;
  note?: string;
  fav?: boolean;
  source: "import" | "hand";
  uid?: string;
  /** Changed by hand: a re-import leaves these alone. */
  edited?: Field[];
  /** When it was first added (ms), for a stable order. */
  created: number;
  deleted?: undefined;
}
/** A deleted person: kept a year (TOMBSTONE_MS) with only match hashes, so a re-import knows. */
export interface Removed extends Stamped {
  deleted: true;
  match: string[];
}
export type Entry = Person | Removed;
export type PersonWithId = Person & { id: string };

export const readPeopleMap = (raw: unknown) => readItems<Entry>(raw);
export function listPeople(raw: unknown): PersonWithId[] {
  return Object.entries(readPeopleMap(raw).items)
    .filter((e): e is [string, Person] => !e[1].deleted && !!(e[1] as Person).name && !!(e[1] as Person).birthday)
    .map(([id, p]) => ({ ...p, id }));
}

// ---------- matching ----------

/** Names compared without case, accents or extra spaces. */
export const foldName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** FNV-1a, twice (64 bits as hex): enough to recognise, not to read back. */
function hash(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}
const pad = (n: number) => String(n).padStart(2, "0");
export const uidKey = (uid: string) => `u:${hash(`uid|${uid.trim()}`)}`;
export const nameKey = (name: string, b: Birthday) => `n:${hash(`name|${foldName(name)}|${pad(b.month)}-${pad(b.day)}`)}`;
export const matchKeys = (p: { uid?: string; name: string; birthday: Birthday }) => [...(p.uid ? [uidKey(p.uid)] : []), nameKey(p.name, p.birthday)];

/** The id an imported person gets: the same on every device for the same card, so two imports never duplicate. */
export const importId = (c: ContactCard) => `c${hash(c.uid ? `uid|${c.uid}` : `name|${foldName(c.name)}|${c.birthday.month}-${c.birthday.day}`)}`;

// ---------- dates (calendar dates in the profile zone) ----------

const isLeap = (y: number) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);

/** This person's birthday in `year` (YYYY-MM-DD): Feb 29 is Feb 28 in other years. */
export function birthdayIn(b: Birthday, year: number): string {
  const day = b.month === 2 && b.day === 29 && !isLeap(year) ? 28 : b.day;
  return `${year}-${pad(b.month)}-${pad(day)}`;
}

/** Today's calendar date in `zone`. */
export const todayIn = (ms: number, zone: string) => wallIn(ms, zone).date;

/** The next birthday on or after `today`. */
export function nextBirthday(b: Birthday, today: string): string {
  const y = +today.slice(0, 4);
  const d = birthdayIn(b, y);
  return d >= today ? d : birthdayIn(b, y + 1);
}
/** The last birthday on or before `today`. */
export function lastBirthday(b: Birthday, today: string): string {
  const y = +today.slice(0, 4);
  const d = birthdayIn(b, y);
  return d <= today ? d : birthdayIn(b, y - 1);
}
export const daysUntil = (b: Birthday, today: string) => daysFrom(today, nextBirthday(b, today));
export const isBirthday = (b: Birthday, today: string) => birthdayIn(b, +today.slice(0, 4)) === today;

/** The age turned on the birthday that falls on `date` (its year), when the birth year is known. */
export function ageOn(b: Birthday, date: string): number | null {
  if (!b.year) return null;
  const age = +date.slice(0, 4) - b.year;
  return age >= 1 ? age : null;
}
/** Their age today, when known. */
export function ageNow(b: Birthday, today: string): number | null {
  return ageOn(b, lastBirthday(b, today));
}

export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}
const possessive = (name: string) => `${name}\u2019${name.endsWith("s") ? "" : "s"}`;
export function possessiveName(name: string) {
  return possessive(name);
}

/** "Today is Alex's 30th birthday!" (the age only when the year is known). */
export function todayLine(p: { name: string; birthday: Birthday }, today: string): string {
  const age = ageOn(p.birthday, today);
  return `Today is ${possessive(p.name)} ${age ? `${ordinal(age)} ` : ""}birthday!`;
}

/** "in 3 days", "tomorrow", "today"; "2 days ago", "yesterday". */
export function relDays(n: number): string {
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** "Dec 24" (the date's own month and day; no zone involved). */
export function shortDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
}
/** "April 12, 1990" or "April 12". */
export function longBirthday(b: Birthday): string {
  const d = new Date(Date.UTC(b.year ?? 2000, b.month - 1, b.day));
  return d.toLocaleDateString("en-CA", { month: "long", day: "numeric", ...(b.year ? { year: "numeric" } : {}), timeZone: "UTC" });
}

export const RECENT_DAYS = 7;
export const UPCOMING_COUNT = 4;

export interface Dated {
  person: PersonWithId;
  /** The birthday's date (YYYY-MM-DD) in this window. */
  date: string;
  /** Days from today (negative = past). */
  days: number;
}

/** The card: today's birthdays, the last 7 days (newest first), and the next few after today (each person once). */
export function cardSections(people: readonly PersonWithId[], today: string, upcoming = UPCOMING_COUNT) {
  const todays: Dated[] = [];
  const recent: Dated[] = [];
  const next: Dated[] = [];
  for (const person of people) {
    const last = lastBirthday(person.birthday, today);
    const ago = daysFrom(last, today);
    if (ago === 0) todays.push({ person, date: today, days: 0 });
    else if (ago <= RECENT_DAYS) recent.push({ person, date: last, days: -ago });
    // Shown today or under Recently already: not again a year ahead under Coming up.
    if (ago > RECENT_DAYS) {
      const nb = nextBirthday(person.birthday, addDays(today, 1));
      next.push({ person, date: nb, days: daysFrom(today, nb) });
    }
  }
  const byName = (a: Dated, b: Dated) => (b.person.fav ? 1 : 0) - (a.person.fav ? 1 : 0) || a.person.name.localeCompare(b.person.name);
  todays.sort(byName);
  recent.sort((a, b) => b.days - a.days || byName(a, b));
  next.sort((a, b) => a.days - b.days || byName(a, b));
  return { today: todays, recent, upcoming: next.slice(0, upcoming) };
}

/** The card shows this many people (its minimum), and up to CARD_FILL_MAX when its row has spare height. */
export const CARD_MAX = 4;
export const CARD_FILL_MAX = 8;

/**
 * What the card shows, `max` people at most: today's first (at most CARD_MAX; the rest counted in
 * `moreToday`), then the most recent of Recently (at most one), then Coming up for what's left. A row
 * with spare height raises `max` (useFillCount): the extras are always more of Coming up.
 */
export function cardPicks(s: ReturnType<typeof cardSections>, max = CARD_MAX) {
  const today = s.today.slice(0, Math.min(max, CARD_MAX));
  const recent = s.recent.slice(0, Math.min(1, max - today.length));
  const upcoming = s.upcoming.slice(0, Math.max(0, max - today.length - recent.length));
  return { today, moreToday: s.today.length - today.length, recent, upcoming };
}

/** How many people the card could show at most (for the fill: today's up to CARD_MAX, one recent, all upcoming). */
export const cardTotal = (s: ReturnType<typeof cardSections>) => Math.min(s.today.length, CARD_MAX) + Math.min(s.recent.length, 1) + s.upcoming.length;

// ---------- the list ----------

export type SortBy = "next" | "name";
export function sortPeople(people: readonly PersonWithId[], by: SortBy, today: string): PersonWithId[] {
  const name = (a: PersonWithId, b: PersonWithId) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id);
  return [...people].sort(by === "name" ? name : (a, b) => daysUntil(a.birthday, today) - daysUntil(b.birthday, today) || name(a, b));
}
/** `keep`: people unstarred while the Favourites filter is on stay listed until it's turned off. */
export function filterPeople(people: readonly PersonWithId[], query: string, favouritesOnly: boolean, keep?: ReadonlySet<string>): PersonWithId[] {
  const words = foldName(query).split(" ").filter(Boolean);
  return people.filter((p) => (!favouritesOnly || p.fav || !!keep?.has(p.id)) && words.every((w) => foldName(p.name).includes(w)));
}

// ---------- edits (local writes) ----------

const later = (m: Items<Entry>, id: string, now: number) => Math.max(now, (m.items[id]?.at ?? 0) + 1);

export interface PersonInput {
  name: string;
  birthday: Birthday;
  phones: Phone[];
  email?: string;
  note?: string;
  fav?: boolean;
}
const clean = (x: PersonInput) => ({
  name: x.name.replace(/\s+/g, " ").trim(),
  birthday: x.birthday.year ? x.birthday : { month: x.birthday.month, day: x.birthday.day },
  phones: x.phones.filter((p) => /\d/.test(p.number)).map((p) => ({ number: p.number.trim(), ...(p.label ? { label: p.label } : {}) })),
  ...(x.email?.trim() ? { email: x.email.trim() } : {}),
  ...(x.note?.trim() ? { note: x.note.trim() } : {}),
});

/** Add someone by hand: everything they typed counts as a hand edit. */
export function addPerson(raw: unknown, id: string, input: PersonInput, now: number): Items<Entry> {
  const m = readPeopleMap(raw);
  const c = clean(input);
  const edited: Field[] = ["name", "birthday", ...(c.phones.length ? (["phones"] as const) : []), ...(c.email ? (["email"] as const) : [])];
  return { v: 1, items: { ...m.items, [id]: { ...c, fav: !!input.fav, source: "hand", edited, created: now, at: later(m, id, now) } } };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Edit by hand: changed fields are marked, so a re-import leaves them. */
export function editPerson(raw: unknown, id: string, input: PersonInput, now: number): Items<Entry> {
  const m = readPeopleMap(raw);
  const p = m.items[id];
  if (!p || p.deleted) return m;
  const c = clean(input);
  const edited = new Set(p.edited ?? []);
  if (c.name !== p.name) edited.add("name");
  if (!same(c.birthday, p.birthday)) edited.add("birthday");
  if (!same(c.phones, p.phones)) edited.add("phones");
  if ((c.email ?? "") !== (p.email ?? "")) edited.add("email");
  const next: Person = { ...p, ...c, fav: input.fav ?? p.fav, edited: [...edited], at: later(m, id, now) };
  if (!c.email) delete next.email;
  if (!c.note) delete next.note;
  return { v: 1, items: { ...m.items, [id]: next } };
}

export function setFavourite(raw: unknown, id: string, fav: boolean, now: number): Items<Entry> {
  const m = readPeopleMap(raw);
  const p = m.items[id];
  if (!p || p.deleted) return m;
  return { v: 1, items: { ...m.items, [id]: { ...p, fav, at: later(m, id, now) } } };
}

/** Delete: a marker with match hashes only (no name), for a year. Returns the old copy for Undo. */
export function deletePerson(raw: unknown, id: string, now: number): { map: Items<Entry>; old: Person | null } {
  const m = readPeopleMap(raw);
  const p = m.items[id];
  if (!p || p.deleted) return { map: m, old: null };
  return { map: { v: 1, items: { ...m.items, [id]: { deleted: true, match: matchKeys(p), at: later(m, id, now) } } }, old: p };
}

/** Undo a delete: the old copy, newer than the marker. */
export function restorePerson(raw: unknown, id: string, old: Person, now: number): Items<Entry> {
  const m = readPeopleMap(raw);
  return { v: 1, items: { ...m.items, [id]: { ...old, at: later(m, id, now) } } };
}

// ---------- import ----------

export type RowStatus = "new" | "update" | "same" | "removed";
export interface PreviewRow {
  /** The person's id (existing, removed, or new). */
  id: string;
  card: ContactCard;
  status: RowStatus;
  /** Ticked at first: everyone but "Previously removed". */
  ticked: boolean;
}

/** What importing a card would change on an existing person (hand-edited fields and the favourite never). */
function merged(p: Person, c: ContactCard): Person {
  const e = new Set(p.edited ?? []);
  const next: Person = { ...p, ...(c.uid ? { uid: c.uid } : {}) };
  if (!e.has("name")) next.name = c.name;
  if (!e.has("birthday")) next.birthday = c.birthday;
  if (!e.has("phones")) next.phones = c.phones;
  if (!e.has("email")) {
    if (c.email) next.email = c.email;
    else delete next.email;
  }
  return next;
}

/**
 * The preview: each card once (a card repeated in the file counts once), matched to someone you have
 * by UID, else name + birthday; someone you deleted shows unticked as "Previously removed".
 */
export function planImport(raw: unknown, cards: readonly ContactCard[]): PreviewRow[] {
  const m = readPeopleMap(raw);
  const byKey = new Map<string, string>();
  // UIDs first, so a UID match beats a name match.
  for (const pass of ["u:", "n:"]) {
    for (const [id, e] of Object.entries(m.items)) {
      const keys = e.deleted ? e.match : matchKeys(e);
      for (const k of keys) if (k.startsWith(pass) && !byKey.has(k)) byKey.set(k, id);
    }
  }
  const rows: PreviewRow[] = [];
  const seen = new Set<string>();
  for (const card of cards) {
    const keys = matchKeys(card);
    const id = (card.uid && byKey.get(uidKey(card.uid))) || byKey.get(nameKey(card.name, card.birthday)) || importId(card);
    if (seen.has(id)) continue;
    seen.add(id);
    keys.forEach((k) => byKey.set(k, id));
    const e = m.items[id];
    const status: RowStatus = !e ? "new" : e.deleted ? "removed" : same({ ...merged(e, card), at: 0 }, { ...e, at: 0 }) ? "same" : "update";
    rows.push({ id, card, status, ticked: status !== "removed" });
  }
  return rows;
}

/** Save the ticked rows: new people added, matches updated (never their hand edits or favourite). */
export function applyImport(raw: unknown, rows: readonly PreviewRow[], now: number): Items<Entry> {
  const m = readPeopleMap(raw);
  const items = { ...m.items };
  for (const r of rows) {
    if (!r.ticked) continue;
    const e = items[r.id];
    const at = Math.max(now, (e?.at ?? 0) + 1);
    if (e && !e.deleted) {
      const next = merged(e, r.card);
      if (!same({ ...next, at: 0 }, { ...e, at: 0 })) items[r.id] = { ...next, at };
    } else {
      const { uid, name, birthday, phones, email } = r.card;
      items[r.id] = { name, birthday, phones, ...(email ? { email } : {}), ...(uid ? { uid } : {}), fav: false, source: "import", created: now, at };
    }
  }
  return { v: 1, items };
}

// ---------- messaging ----------

export const GREETING = "Happy birthday!";
/** An sms: link with the greeting filled in: "&body=" for Apple devices (iPhone, iPad, Mac), "?body=" elsewhere. */
export function smsHref(number: string, apple: boolean, body = GREETING): string {
  const n = number.replace(/[^\d+]/g, "");
  return `sms:${n}${apple ? "&" : "?"}body=${encodeURIComponent(body)}`;
}
export const mailtoHref = (email: string, subject = GREETING) => `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}`;

// ---------- the favourites' alert ----------

export const BIRTHDAY_NOTIFY_KEY = "notifications.birthdays";
export interface BirthdayNotify {
  v: 1;
  /** Off by default; `push` on by default (nothing sends until `on`, and push isn't built yet). */
  favourites: { on: boolean; push: boolean };
}
export function readBirthdayNotify(raw: unknown): BirthdayNotify {
  const f = (raw as Partial<BirthdayNotify> | null)?.favourites;
  return { v: 1, favourites: { on: f?.on === true, push: typeof f?.push === "boolean" ? f.push : true } };
}

export const BIRTHDAY_DISMISS_KEY = "alerts:birthdays";
export interface DismissedBirthdays {
  v: 1;
  dismissed: Record<string, number>;
}
const DISMISS_KEEP_MS = 2 * 86_400_000;
export function readDismissedBirthdays(raw: unknown): DismissedBirthdays {
  const d = (raw as Partial<DismissedBirthdays> | null)?.dismissed;
  const dismissed: Record<string, number> = {};
  if (d && typeof d === "object") for (const [k, v] of Object.entries(d)) if (typeof v === "number") dismissed[k] = v;
  return { v: 1, dismissed };
}
export function dismissBirthdays(raw: unknown, ids: readonly string[], now: number): DismissedBirthdays {
  const d = readDismissedBirthdays(raw).dismissed;
  const kept = Object.fromEntries(Object.entries(d).filter(([, at]) => now - at < DISMISS_KEEP_MS));
  for (const id of ids) kept[id] = now;
  return { v: 1, dismissed: kept };
}

export const ALERT_HOUR = 8;
/** The alert (and notification) id for a person's birthday on a date: once per person per year. */
export const birthdayAlertId = (personId: string, date: string) => `birthday:${personId}:${date.slice(0, 4)}`;

export { instantAt } from "./zoneTime.ts";

export interface BirthdayAlert {
  id: string;
  person: PersonWithId;
  date: string;
  /** 8:00 a.m. on the day in the profile zone (ms): the notification's time, the same on every device. */
  time: number;
}

/**
 * Favourites whose birthday is today in the profile zone, from 8:00 a.m. there until midnight (so a first
 * open later that day still shows it; a day that has passed never does). Only starred people, only when
 * the setting is on, never one closed on any device.
 */
export function dueBirthdayAlerts(people: readonly PersonWithId[], now: number, zone: string, dismissed: DismissedBirthdays, setting: BirthdayNotify): BirthdayAlert[] {
  if (!setting.favourites.on) return [];
  const wall = wallIn(now, zone);
  if (wall.hour < ALERT_HOUR) return [];
  return people
    .filter((p) => p.fav && isBirthday(p.birthday, wall.date))
    .map((person) => ({ id: birthdayAlertId(person.id, wall.date), person, date: wall.date, time: instantAt(wall.date, ALERT_HOUR, zone) }))
    .filter((a) => !dismissed.dismissed[a.id])
    .sort((a, b) => a.person.name.localeCompare(b.person.name));
}
