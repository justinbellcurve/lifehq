"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { searchCities } from "@/lib/geocode";
import { placeLabel, type Place } from "@/lib/trips";

interface Props {
  label: string;
  value: Place | null;
  onChange: (place: Place | null) => void;
  hint?: string;
}

type Results = { query: string; items: Place[]; error?: boolean };

/** City picker: type a name, choose a match (Open-Meteo geocoding) to store its coordinates. */
export function CityField({ label, value, onChange, hint }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);

  const q = query.trim();
  useEffect(() => {
    if (q.length < 2) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      searchCities(q, ctrl.signal)
        .then((items) => setResults({ query: q, items }))
        .catch(() => !ctrl.signal.aborted && setResults({ query: q, items: [], error: true }));
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  const current = results?.query === q ? results : null;
  const items = current?.items ?? [];
  const open = focused && !value && q.length >= 2 && items.length > 0;
  const status = !value && q.length >= 2 && current
    ? current.error
      ? "Couldn't search right now."
      : items.length === 0
        ? "No matching cities."
        : null
    : null;

  function choose(place: Place) {
    onChange(place);
    setQuery("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (a + step + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault(); // pick a city, don't submit the form
      choose(items[Math.min(active, items.length - 1)]);
    } else if (e.key === "Escape") {
      e.preventDefault(); // close the list, not the panel
      e.stopPropagation();
      setFocused(false);
    }
  }

  return (
    <div className="relative grid gap-1">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <input
        id={id}
        className="field"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-describedby={`${id}-status`}
        autoComplete="off"
        placeholder="Search for a city"
        value={value ? placeLabel(value) : query}
        onChange={(e) => {
          // Editing a chosen city clears it and searches again by the name part.
          if (value) onChange(null);
          setQuery(value ? e.target.value.split(",")[0] : e.target.value);
          setActive(0);
          setFocused(true);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={`${label} matches`}
        hidden={!open}
        className="absolute top-full right-0 left-0 z-10 mt-1 grid max-h-64 overflow-y-auto rounded-xl border border-line bg-bg p-1 shadow-lg"
      >
        {items.map((place, i) => (
          <li
            key={`${place.latitude},${place.longitude}`}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            className="cursor-pointer rounded-lg px-3 py-2 aria-selected:bg-sunk"
            onMouseDown={(e) => e.preventDefault()} // keep focus in the input
            onMouseEnter={() => setActive(i)}
            onClick={() => choose(place)}
          >
            <span className="font-medium">{place.name}</span>
            <span className="text-sm text-muted"> · {[place.region, place.country].filter(Boolean).join(", ")}</span>
          </li>
        ))}
      </ul>
      <p id={`${id}-status`} className="text-xs text-muted" aria-live="polite">
        {status ?? hint ?? ""}
      </p>
    </div>
  );
}
