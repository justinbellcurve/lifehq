"use client";

import { useState, type RefObject } from "react";
import { BellIcon, CakeIcon, MessageIcon, PencilIcon, PlusIcon, SearchIcon, StarIcon, TrashIcon, UploadIcon } from "@/components/icons";
import { SlidePanel, type SubView } from "@/components/SlidePanel";
import { Toast } from "@/components/Toast";
import { openMenuAt } from "@/components/menu/menuNav";
import { ageNow, BIRTHDAY_NOTIFY_KEY, daysUntil, filterPeople, longBirthday, nextBirthday, ordinal, readBirthdayNotify, relDays, shortDate, sortPeople, type PersonWithId, type SortBy } from "@/lib/birthdayModel";
import { usePeople } from "@/lib/birthdays";
import { useStored } from "@/lib/store";
import { ContactOptions } from "./ContactOptions";
import { ImportView } from "./ImportView";
import { PersonForm } from "./PersonForm";

export type Level = { kind: "person"; id: string } | { kind: "message"; id: string } | { kind: "edit"; id: string } | { kind: "add" } | { kind: "import" };
type ToastState = { id: string; message: string; undo?: () => void } | null;

/** The Birthdays panel ("View birthdays"): everyone, then a person, their message options, add, edit and import as levels. */
export function BirthdaysPanel({
  open,
  stack,
  setStack,
  onClose,
  returnFocusRef,
  today,
}: {
  open: boolean;
  stack: Level[];
  setStack: (fn: (s: Level[]) => Level[]) => void;
  onClose: () => void;
  returnFocusRef: RefObject<HTMLElement | null>;
  today: string;
}) {
  const people = usePeople();
  const [toast, setToast] = useState<ToastState>(null);
  const say = (message: string, undo?: () => void) => setToast({ id: `${Date.now()}`, message, undo });
  const push = (l: Level) => setStack((s) => [...s, l]);
  const pop = () => setStack((s) => s.slice(0, -1));
  const thisYear = +today.slice(0, 4);
  // The list's search, sort, filter and kept rows start afresh each time the panel opens.
  const [opens, setOpens] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpens((n) => n + 1);
  }

  const sub: SubView[] = [];
  for (const l of stack) {
    if (l.kind === "add") {
      sub.push({
        key: "add",
        title: "Add a birthday",
        content: (
          <PersonForm
            thisYear={thisYear}
            onSave={(v) => {
              const id = people.add(v);
              setStack((s) => [...s.slice(0, -1), { kind: "person", id }]);
              say(`Added ${v.name.trim()}`);
            }}
          />
        ),
      });
      continue;
    }
    if (l.kind === "import") {
      sub.push({
        key: "import",
        title: "Import contacts",
        content: (
          <ImportView
            onDone={(added, updated) => {
              pop();
              say([added && `Added ${added}`, updated && `updated ${updated}`].filter(Boolean).join(", ").replace(/^u/, "U") || "Nothing changed");
            }}
          />
        ),
      });
      continue;
    }
    const p = people.byId(l.id);
    if (!p) break;
    if (l.kind === "person")
      sub.push({
        key: `person:${p.id}`,
        title: p.name,
        content: (
          <PersonView
            person={p}
            today={today}
            onFav={() => people.setFav(p.id, !p.fav)}
            onEdit={() => push({ kind: "edit", id: p.id })}
            onCopied={(m) => say(m)}
            onDelete={() => {
              const old = people.remove(p.id);
              pop();
              say(`Deleted ${p.name}`, old ? () => people.restore(p.id, old) : undefined);
            }}
          />
        ),
      });
    else if (l.kind === "message")
      sub.push({
        key: `message:${p.id}`,
        title: `Message ${p.name.split(" ")[0]}`,
        content: (
          <div className="grid gap-3 px-2 pb-6" data-message-view>
            <p className="text-sm text-muted">&ldquo;Happy birthday!&rdquo; is filled in; change it before you send.</p>
            <ContactOptions person={p} onCopied={(m) => say(m)} />
          </div>
        ),
      });
    else
      sub.push({
        key: `edit:${p.id}`,
        title: `Edit ${p.name}`,
        content: (
          <PersonForm
            person={p}
            thisYear={thisYear}
            onSave={(v) => {
              people.edit(p.id, v);
              pop();
              say("Saved");
            }}
          />
        ),
      });
  }

  return (
    <SlidePanel
      open={open}
      onClose={() => {
        onClose();
        setToast(null);
      }}
      title="Birthdays"
      closeLabel="Close birthdays"
      returnFocusRef={returnFocusRef}
      size="md"
      sub={sub.length ? sub : null}
      onBack={pop}
    >
      <PeopleList
        key={opens}
        people={people.list}
        today={today}
        onOpen={(id) => setStack(() => [{ kind: "person", id }])}
        onAdd={() => setStack(() => [{ kind: "add" }])}
        onImport={() => setStack(() => [{ kind: "import" }])}
        onStar={(p, filtered) => {
          people.setFav(p.id, !p.fav);
          // Unstarred under the Favourites filter: the row stays (PeopleList keeps it), and Undo stars it again.
          if (p.fav && filtered) say(`Removed ${p.name} from favourites`, () => people.setFav(p.id, true));
        }}
        onNotifySettings={() => {
          // One panel at a time: close this one, then open the widget's Notifications section; focus returns to what opened Birthdays.
          const el = returnFocusRef.current;
          onClose();
          setToast(null);
          setTimeout(() => openMenuAt("widgets", el, { id: "birthdays", section: "notifications" }), 0);
        }}
      />
      {toast && <Toast id={toast.id} message={toast.message} actionLabel={toast.undo ? "Undo" : undefined} onAction={toast.undo} onDismiss={() => setToast(null)} />}
    </SlidePanel>
  );
}

function when(p: PersonWithId, today: string) {
  const days = daysUntil(p.birthday, today);
  return `${shortDate(nextBirthday(p.birthday, today))} · ${relDays(days)}`;
}

function PeopleList({
  people,
  today,
  onOpen,
  onAdd,
  onImport,
  onStar,
  onNotifySettings,
}: {
  people: PersonWithId[];
  today: string;
  onOpen: (id: string) => void;
  onAdd: () => void;
  onImport: () => void;
  onStar: (p: PersonWithId, filtered: boolean) => void;
  onNotifySettings: () => void;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortBy>("next");
  const [favs, setFavs] = useState(false);
  /** Unstarred while the Favourites filter is on: still listed until the filter is turned off. */
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const [rawNotify] = useStored(BIRTHDAY_NOTIFY_KEY);
  const notifyOn = readBirthdayNotify(rawNotify).favourites.on;
  const shown = sortPeople(filterPeople(people, query, favs, kept), sort, today);
  const star = (p: PersonWithId) => {
    if (p.fav && favs) setKept((k) => new Set(k).add(p.id));
    onStar(p, favs);
  };
  return (
    <div className="grid gap-4 px-2 pb-6" data-people>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary inline-flex min-h-11 items-center gap-1.5" onClick={onAdd}>
          <PlusIcon width={18} height={18} /> Add a birthday
        </button>
        <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5" onClick={onImport}>
          <UploadIcon width={18} height={18} /> Import contacts
        </button>
      </div>
      {people.length > 0 && (
        <>
          <div className="relative">
            <SearchIcon width={18} height={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input type="search" className="field w-full pl-9" placeholder="Search by name" aria-label="Search birthdays by name" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Sort" className="flex gap-1">
              {(["next", "name"] as const).map((s) => (
                <button key={s} type="button" className="btn min-h-11" aria-pressed={sort === s} onClick={() => setSort(s)}>
                  {s === "next" ? "Next birthday" : "Name"}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn inline-flex min-h-11 items-center gap-1.5"
              aria-pressed={favs}
              onClick={() => {
                setFavs((f) => !f);
                setKept(new Set());
              }}
              data-fav-filter
            >
              <StarIcon width={16} height={16} fill={favs ? "currentColor" : "none"} aria-hidden="true" /> Favourites
            </button>
          </div>
          <p className="text-sm text-muted" aria-live="polite">
            {shown.length === people.length ? `${people.length} ${people.length === 1 ? "person" : "people"}` : `${shown.length} of ${people.length}`}
          </p>
          {!notifyOn && (
            <button
              type="button"
              className="-my-2 inline-flex min-h-11 w-fit cursor-pointer items-center gap-1.5 text-left text-sm font-medium text-accent underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-accent"
              onClick={onNotifySettings}
              data-notify-hint
            >
              <BellIcon width={16} height={16} aria-hidden="true" className="shrink-0" /> Turn on notifications for favourites
            </button>
          )}
          <ul className="grid gap-1">
            {shown.map((p) => (
              <li key={p.id} className="flex items-center gap-1">
                <button type="button" className="menu-row min-w-0 flex-1" onClick={() => onOpen(p.id)} data-person={p.id}>
                  <span className="grid min-w-0 flex-1">
                    <span className="font-medium break-words">{p.name}</span>
                    <span className="text-sm text-muted">{when(p, today)}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-pressed={!!p.fav}
                  aria-label={`${p.fav ? "Unfavourite" : "Favourite"} ${p.name}`}
                  onClick={() => star(p)}
                  data-row-star={p.id}
                >
                  <StarIcon width={20} height={20} fill={p.fav ? "currentColor" : "none"} className={p.fav ? "text-sun" : undefined} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {!shown.length && <p className="px-2 text-sm text-muted">{favs && !query ? "No favourites yet. Tap the star beside someone." : "No one matches."}</p>}
        </>
      )}
      {!people.length && <p className="text-sm text-muted">No birthdays yet. Import them from your contacts, or add one by hand.</p>}
    </div>
  );
}

function PersonView({ person: p, today, onFav, onEdit, onDelete, onCopied }: { person: PersonWithId; today: string; onFav: () => void; onEdit: () => void; onDelete: () => void; onCopied: (m: string) => void }) {
  const days = daysUntil(p.birthday, today);
  const age = ageNow(p.birthday, today);
  const turning = p.birthday.year && days > 0 ? +nextBirthday(p.birthday, today).slice(0, 4) - p.birthday.year : null;
  return (
    <div className="grid gap-5 px-2 pb-6" data-person-view={p.id}>
      <div className="flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-sunk text-accent">
          <CakeIcon aria-hidden="true" />
        </span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p className="font-display text-xl font-bold">{longBirthday(p.birthday)}</p>
          <p className="text-sm text-muted" data-person-when>
            {days === 0 ? `Birthday today${age ? `: ${ordinal(age)}` : ""}` : `Next birthday ${relDays(days)}, ${shortDate(nextBirthday(p.birthday, today))}${turning ? ` (turns ${turning})` : ""}`}
          </p>
          {age !== null && days !== 0 && <p className="text-sm text-muted">Age {age}</p>}
        </div>
        <button type="button" className="icon-btn" aria-pressed={!!p.fav} aria-label="Favourite" onClick={onFav} data-fav-toggle>
          <StarIcon fill={p.fav ? "currentColor" : "none"} className={p.fav ? "text-sun" : ""} />
        </button>
      </div>
      {p.note && <p className="rounded-xl bg-sunk p-3 text-sm whitespace-pre-wrap">{p.note}</p>}
      <section aria-label="Say happy birthday" className="grid gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <MessageIcon width={18} height={18} className="text-muted" aria-hidden="true" /> Say happy birthday
        </h3>
        <ContactOptions person={p} onCopied={onCopied} />
      </section>
      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button type="button" className="btn inline-flex min-h-11 items-center gap-1.5" onClick={onEdit}>
          <PencilIcon width={18} height={18} /> Edit
        </button>
        <button type="button" className="btn btn-destructive inline-flex min-h-11 items-center gap-1.5" onClick={onDelete} data-delete>
          <TrashIcon width={18} height={18} className="text-warn" /> Delete
        </button>
      </div>
      <p className="text-xs text-muted">{p.source === "import" ? "Imported from your contacts." : "Added by hand."}</p>
    </div>
  );
}
