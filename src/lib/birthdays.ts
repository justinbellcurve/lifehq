"use client";

import { useMemo } from "react";
import {
  addPerson,
  deletePerson,
  editPerson,
  listPeople,
  PEOPLE_KEY,
  restorePerson,
  setFavourite,
  todayIn,
  type Person,
  type PersonInput,
} from "./birthdayModel";
import { useTimeZone } from "./profile";
import { updateStored, useStored } from "./store";
import { useNow } from "./useNow";

/** Everyone (synced `birthdays:people`, merged per person) and the edits, each saved at once. */
export function usePeople() {
  const [raw] = useStored<unknown>(PEOPLE_KEY);
  const list = useMemo(() => listPeople(raw), [raw]);
  return {
    raw,
    list,
    byId: (id: string) => list.find((p) => p.id === id) ?? null,
    add: (input: PersonInput) => {
      const id = `h${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      updateStored(PEOPLE_KEY, (cur) => addPerson(cur, id, input, Date.now()));
      return id;
    },
    edit: (id: string, input: PersonInput) => updateStored(PEOPLE_KEY, (cur) => editPerson(cur, id, input, Date.now())),
    setFav: (id: string, fav: boolean) => updateStored(PEOPLE_KEY, (cur) => setFavourite(cur, id, fav, Date.now())),
    /** Returns the old copy, for Undo. */
    remove: (id: string): Person | null => {
      let old: Person | null = null;
      updateStored(PEOPLE_KEY, (cur) => {
        const r = deletePerson(cur, id, Date.now());
        old = r.old;
        return r.map;
      });
      return old;
    },
    restore: (id: string, old: Person) => updateStored(PEOPLE_KEY, (cur) => restorePerson(cur, id, old, Date.now())),
  };
}

/** Today's calendar date in the profile time zone (the device's until one is set). */
export function useBirthdayToday() {
  const now = useNow();
  const tz = useTimeZone();
  const zone = tz.settings?.zone ?? tz.device ?? null;
  return { now, zone, today: now && zone ? todayIn(now.getTime(), zone) : null };
}

/** Apple devices take `sms:<n>&body=`; others `?body=`. */
export const isApple = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod|Macintosh|Mac OS X/.test(navigator.userAgent);
