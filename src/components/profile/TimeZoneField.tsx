"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { LocateIcon } from "@/components/icons";
import { useNow } from "@/lib/useNow";
import { zoneCity } from "@/lib/zoneTime";

let ALL: string[] | null = null;
function allZones(): string[] {
  if (!ALL) {
    try {
      ALL = Intl.supportedValuesOf("timeZone");
    } catch {
      ALL = [];
    }
  }
  return ALL;
}

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** The time in a zone right now ("3:05 p.m."). */
export const timeIn = (zone: string, now: Date) => now.toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: zone });

/**
 * Picks an IANA time zone by typing a city or zone ("Madrid", "Europe/M"): each match shows its
 * city, zone and the time there now. The button beside it sets this device's zone (from the browser,
 * no location prompt).
 */
export function TimeZoneField({
  label,
  hint,
  value,
  onChange,
  device,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (zone: string) => void;
  device: string | null;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const now = useNow();
  const [text, setText] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => {
    const q = fold(text ?? "").trim().replace(/\s+/g, "_");
    if (!q) return [];
    const zones = allZones();
    const starts = zones.filter((z) => fold(zoneCity(z)).replace(/ /g, "_").startsWith(q));
    const rest = zones.filter((z) => !starts.includes(z) && fold(z).includes(q));
    return [...starts, ...rest].slice(0, 20);
  }, [text]);
  const open = text !== null && matches.length > 0;

  const pick = (z: string) => {
    onChange(z);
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
  const shown = value ? `${zoneCity(value)} (${value})` : "";

  return (
    <div className="relative grid min-w-0 gap-1">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-describedby={hint ? hintId : undefined}
          aria-activedescendant={open ? `${id}-opt-${Math.min(active, matches.length - 1)}` : undefined}
          autoComplete="off"
          spellCheck={false}
          className="field min-w-0 flex-1"
          placeholder="Type a city"
          value={text ?? shown}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onFocus={(e) => e.target.select()}
          onBlur={() => setTimeout(() => setText(null), 150)}
          onKeyDown={onKey}
        />
        <button
          type="button"
          className="btn shrink-0 px-3"
          aria-label={device ? `Use this device's time zone (${zoneCity(device)})` : "Use this device's time zone"}
          title="Use this device's time zone"
          disabled={!device || device === value}
          onClick={() => device && pick(device)}
        >
          <LocateIcon width={18} height={18} />
        </button>
      </div>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label={`${label}: matching time zones`}
        className={open ? "absolute top-full right-0 left-0 z-20 mt-1 grid max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-lg" : "hidden"}
      >
        {matches.map((z, i) => (
          <li
            key={z}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-1 aria-selected:bg-sunk"
            onMouseDown={(e) => e.preventDefault()} // keep focus in the input
            onMouseEnter={() => setActive(i)}
            onClick={() => pick(z)}
          >
            <span className="grid min-w-0 flex-1">
              <span className="truncate font-medium">{zoneCity(z)}</span>
              <span className="truncate text-sm text-muted">{z}</span>
            </span>
            {now && <span className="shrink-0 text-sm text-muted tabular-nums">{timeIn(z, now)}</span>}
          </li>
        ))}
      </ul>
      {text !== null && text.trim() && !open && <p className="text-sm text-muted">No time zone matches “{text.trim()}”.</p>}
      <p className="sr-only" aria-live="polite">
        {text !== null && text.trim() ? `${matches.length} time zone${matches.length === 1 ? "" : "s"} found` : ""}
      </p>
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {value && now ? `${hint} It's ${timeIn(value, now)} there now.` : hint}
        </p>
      )}
    </div>
  );
}
