"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CloseIcon } from "@/components/icons";
import { searchStations } from "@/lib/transitModel";
import type { TransitNetworkStation } from "@/lib/transitTypes";

/**
 * Picks a station from a long list by typing part of its name (a city): accents and case don't matter
 * ("Montreal" finds "Montréal"). A combobox: arrow keys move through the matches, Enter picks, Esc
 * closes the list; the chosen station shows as its name, with a clear button.
 */
export function StationSearch({
  label,
  stations,
  value,
  onChange,
  hideLabel = false,
  placeholder = "Type a city",
  focusKey = 0,
}: {
  label: string;
  stations: TransitNetworkStation[];
  value: string | null;
  onChange: (id: string | null) => void;
  hideLabel?: boolean;
  placeholder?: string;
  /** Moves focus here whenever it changes to a number above 0 (e.g. after Clear). */
  focusKey?: number;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const chosen = stations.find((s) => s.id === value) ?? null;
  const [text, setText] = useState<string | null>(null); // null: show the chosen station's name
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusKey > 0) input.current?.focus();
  }, [focusKey]);
  const query = text ?? "";
  const matches = text === null ? [] : searchStations(stations, query, 8);
  const open = matches.length > 0;

  const pick = (s: TransitNetworkStation) => {
    onChange(s.id);
    setText(null);
    setActive(0);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActive((a) => (a + 1) % matches.length);
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActive((a) => (a - 1 + matches.length) % matches.length);
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      pick(matches[Math.min(active, matches.length - 1)]);
    } else if (e.key === "Escape" && text !== null) {
      e.preventDefault();
      e.stopPropagation(); // close the list, not the panel
      setText(null);
    }
  };

  return (
    <div className="relative grid min-w-0 gap-1">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "label"}>
        {label}
      </label>
      <div className="relative">
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? `${id}-opt-${Math.min(active, matches.length - 1)}` : undefined}
          autoComplete="off"
          spellCheck={false}
          className="field w-full min-w-0 pr-10"
          placeholder={placeholder}
          value={text ?? chosen?.name ?? ""}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onFocus={(e) => e.target.select()}
          onBlur={() => setTimeout(() => setText(null), 150)}
          onKeyDown={onKey}
        />
        {(chosen || text) && (
          <button
            type="button"
            className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={`Clear ${label}`}
            onClick={() => {
              onChange(null);
              setText("");
              input.current?.focus();
            }}
          >
            <CloseIcon width={16} height={16} />
          </button>
        )}
      </div>
      <ul id={listId} role="listbox" aria-label={`${label}: matching stations`} className={open ? "absolute top-full right-0 left-0 z-20 mt-1 grid max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-lg" : "hidden"}>
        {matches.map((s, i) => (
          <li
            key={s.id}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            className="flex min-h-11 cursor-pointer items-center rounded-lg px-3 aria-selected:bg-sunk"
            onMouseDown={(e) => e.preventDefault()} // keep focus in the input
            onMouseEnter={() => setActive(i)}
            onClick={() => pick(s)}
          >
            {s.name}
          </li>
        ))}
      </ul>
      {text !== null && query.trim() && !open && <p className="text-sm text-muted">No station matches “{query.trim()}”.</p>}
      <p className="sr-only" aria-live="polite">
        {text !== null && query.trim() ? `${matches.length} station${matches.length === 1 ? "" : "s"} found` : ""}
      </p>
    </div>
  );
}
