"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  airportLabel,
  airportPlace,
  searchAirports,
  useAirports,
  type Airport,
} from "@/lib/airports";
import { placeLabel, type Place } from "@/lib/trips";

interface Props {
  label: string;
  /** The chosen airport (a place with `iata`), or null. */
  value: Place | null;
  onChange: (place: Place | null) => void;
  /** Typed text while nothing is chosen. Controlled so the form can tell "typed but not chosen". */
  query: string;
  onQuery: (query: string) => void;
  placeholder?: string;
  /** Shown under the field when nothing is chosen (e.g. a warning about an unknown saved code). */
  hint?: ReactNode;
  /** Shown instead of search messages until an airport is chosen (e.g. an unknown saved code). */
  warning?: ReactNode;
  /** Extra controls under the field (e.g. "Use my location"). */
  children?: ReactNode;
}

/**
 * Airport picker: type a code, city or airport name and choose a match. Choosing fills code, city,
 * country and coordinates together; the city shows read-only underneath. Typed text alone is never
 * an airport: the form only gets one through `onChange`.
 */
export function AirportField({
  label,
  value,
  onChange,
  query,
  onQuery,
  placeholder = "Code, city or airport",
  hint,
  warning,
  children,
}: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const q = query.trim();
  const list = useAirports(focused || q.length > 0);

  const items = !value && list ? searchAirports(list, q) : [];
  const open = focused && items.length > 0;
  const status = value ? (
    placeLabel(value)
  ) : warning ? (
    <span className="text-warn">{warning}</span>
  ) : q && list && items.length === 0 ? (
    "No matching airport. Try the 3-letter code or the city."
  ) : q && !list ? (
    "Loading airports…"
  ) : null;

  function choose(a: Airport) {
    onChange(airportPlace(a));
    onQuery("");
    setActive(0);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (a + step + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault(); // pick an airport, don't submit the form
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
      <div className="relative">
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
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={placeholder}
          value={value ? airportLabel(value) : query}
          onChange={(e) => {
            // Editing a chosen airport clears it and searches again.
            if (value) {
              onChange(null);
              // Backspacing into "YYZ · Toronto Pearson" clears it; typing over the selection searches.
              onQuery(
                e.target.value.startsWith(`${value.iata} ·`)
                  ? ""
                  : e.target.value,
              );
            } else onQuery(e.target.value);
            setActive(0);
            setFocused(true);
          }}
          onFocus={(e) => {
            setFocused(true);
            if (value) e.currentTarget.select(); // typing replaces the chosen airport
          }}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} matches`}
          hidden={!open}
          className="absolute top-full right-0 left-0 z-10 grid max-h-72 overflow-y-auto rounded-xl border border-line bg-bg p-1 shadow-lg"
        >
          {items.map((a, i) => (
            <li
              key={a.iata}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className="flex min-h-11 cursor-pointer items-baseline gap-2 rounded-lg px-3 py-2 aria-selected:bg-sunk"
              onMouseDown={(e) => e.preventDefault()} // keep focus in the input
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(a)}
            >
              <span className="shrink-0 font-mono font-semibold">{a.iata}</span>
              <span className="min-w-0">
                <span className="font-medium">{a.name}</span>
                <span className="text-sm text-muted">
                  {" · "}
                  {a.city}, {a.country}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p id={`${id}-status`} className="text-sm text-muted" aria-live="polite">
        {status ?? hint ?? ""}
      </p>
      {children}
    </div>
  );
}
