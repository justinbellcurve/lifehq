"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { minutesUntil, searchStops, stopDirections, type ArrivalGroup, type BusArrival, type BusRouteSummary, type BusStopRow } from "@/lib/busModel";
import { clock, weekday } from "@/lib/transit";
import { wallAt, TRANSIT_ZONE } from "@/lib/transitModel";
import type { BusAlert, BusLive, BusStopView } from "@/lib/transitTypes";

/*
 * Stop-based parts shared by bus services (MiWay now; TTC and GO buses can use the same): a route's
 * badge, a stop's next buses per route and direction ("23 Eastbound: 4, 19, 34 min"), what the live
 * data is doing, and stop search by name, intersection or the number on the sign.
 */

/** A route's label ("23", "14A") in its colour (black or white text, whichever reads). */
export function RouteBadge({ label, route, size = "md" }: { label: string; route?: Pick<BusRouteSummary, "color" | "text">; size?: "sm" | "md" }) {
  const bg = route?.color ?? "#555555";
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-md font-display font-bold tabular-nums ${size === "sm" ? "min-w-7 px-1 py-0.5 text-xs" : "min-w-9 px-1.5 py-0.5 text-sm"}`}
      style={{ background: bg, color: textOn(bg) }}
    >
      {label}
    </span>
  );
}

/** Black or white, whichever has more contrast on `hex` (a feed's own text colour can fail). */
function textOn(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? "#000" : "#fff";
}

/** "4", "19 min", or a clock time an hour or more away ("Thu 7:58 a.m." when it isn't today). */
function when(a: BusArrival, nowMs: number, last: boolean) {
  const m = minutesUntil(a.time, nowMs);
  if (m < 60) return m === 0 ? "Due" : last ? `${m} min` : `${m}`;
  const day = wallAt(a.time, TRANSIT_ZONE).date !== wallAt(nowMs, TRANSIT_ZONE).date;
  return `${day ? `${weekday(a.time)} ` : ""}${clock(a.time)}`;
}

/** One time in a row: live ones marked, cancelled and skipped ones struck through and said so. */
function Time({ a, nowMs, last }: { a: BusArrival; nowMs: number; last: boolean }) {
  const text = when(a, nowMs, last);
  if (a.cancelled || a.skipped)
    return (
      <span className="text-ink/70">
        <s>{text}</s> <span className="text-xs font-medium">{a.cancelled ? "cancelled" : "skips stop"}</span>
      </span>
    );
  return (
    <span className={a.live ? "font-semibold" : undefined}>
      {a.live && <LiveDot />}
      {text}
      <span className="sr-only">{a.live ? " (live)" : " (scheduled)"}</span>
    </span>
  );
}

/** The mark for a live time: a small filled dot (with "live" read out beside each time). */
export function LiveDot() {
  return <span aria-hidden="true" className="mr-1 inline-block size-1.5 -translate-y-0.5 rounded-full bg-good" />;
}

/** "23 Eastbound: 4, 19, 34 min", per route and direction, soonest first; tapping a route opens it. */
export function ArrivalList({
  groups,
  nowMs,
  routes,
  onRoute,
  limit = 3,
}: {
  groups: ArrivalGroup[];
  nowMs: number;
  routes: BusRouteSummary[];
  onRoute?: (route: string, el: HTMLElement) => void;
  limit?: number;
}) {
  const byId = new Map(routes.map((r) => [r.id, r]));
  return (
    <ul className="grid gap-1.5">
      {groups.map((g) => {
        const shown = g.arrivals.filter((a) => a.time >= nowMs - 30_000).slice(0, limit + g.arrivals.filter((a) => a.cancelled || a.skipped).length);
        if (!shown.length) return null;
        const body = (
          <>
            <RouteBadge label={g.label} route={byId.get(g.route)} />
            <span className="grid min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold" data-bound>
                  {g.title.slice(g.label.length + 1)}
                  <span aria-hidden="true">:</span>
                </span>
                <span className="tabular-nums">
                  {shown.map((a, i) => (
                    <span key={a.key}>
                      {i > 0 && ", "}
                      {/* "min" after the last of a run of minutes ("4, 19 min, 4:10 p.m."). */}
                      <Time a={a} nowMs={nowMs} last={i === shown.length - 1 || minutesUntil(shown[i + 1].time, nowMs) >= 60} />
                    </span>
                  ))}
                </span>
              </span>
              <span className="truncate text-xs text-ink/75">{g.head}</span>
            </span>
          </>
        );
        return (
          <li key={`${g.label}|${g.dir}|${g.head}`}>
            {onRoute ? (
              <button
                type="button"
                className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg py-1 text-left hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-accent"
                aria-haspopup="dialog"
                onClick={(e) => onRoute(g.route, e.currentTarget)}
              >
                {body}
              </button>
            ) : (
              <div className="flex items-start gap-2.5 py-1">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Says what the times are: live where marked, or scheduled only and why. */
export function LiveNote({ live, hasLive }: { live: BusLive; hasLive: boolean }) {
  if (live.status === "failed") return <p className="text-xs font-medium text-ink/80">Live times aren&apos;t available right now. These are scheduled times.</p>;
  if (live.status === "stale") return <p className="text-xs font-medium text-ink/80">Live times are out of date. These are scheduled times.</p>;
  return (
    <p className="text-xs text-ink/75">
      {hasLive ? (
        <>
          <LiveDot />
          Live: a bus on its way. Other times are scheduled.
        </>
      ) : (
        "Scheduled times. Live times show once a bus is on its way."
      )}
    </p>
  );
}

/** A warning pill: how many current alerts touch what's shown. */
export function AlertBadge({ alerts, onOpen }: { alerts: BusAlert[]; onOpen: (el: HTMLElement) => void }) {
  if (!alerts.length) return null;
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-warn px-2.5 text-xs font-semibold text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      onClick={(e) => onOpen(e.currentTarget)}
    >
      <span aria-hidden="true">⚠</span>
      {alerts.length === 1 ? "1 alert" : `${alerts.length} alerts`}
    </button>
  );
}

/** "#1234 · Eastbound", "#2104 · Drop-off only". */
export const stopLine = (s: BusStopRow) => [s[1] && `#${s[1]}`, s[6] ? stopDirections(s[5]) : "Drop-off only"].filter(Boolean).join(" · ");

/**
 * Finds a stop by name, intersection ("hurontario eglinton") or the number on the sign. Each match
 * shows its number and direction: stops across the street from each other often share a name.
 */
export function StopSearch({
  stops,
  onPick,
  label = "Find a stop",
  autoFocus = false,
  children,
}: {
  stops: BusStopRow[];
  onPick: (stop: BusStopRow) => void;
  label?: string;
  autoFocus?: boolean;
  /** Shown under the field when nothing is typed. */
  children?: ReactNode;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const matches = searchStops(stops, text, 8);
  const open = matches.length > 0;
  const pick = (s: BusStopRow) => {
    onPick(s);
    setText("");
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
    } else if (e.key === "Escape" && text) {
      e.preventDefault();
      e.stopPropagation(); // clear the search, not close the panel
      setText("");
    }
  };
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="relative">
        <SearchIcon aria-hidden="true" width={18} height={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input
          ref={input}
          id={id}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open ? `${id}-opt-${Math.min(active, matches.length - 1)}` : undefined}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          enterKeyHint="search"
          className="field w-full min-w-0 pr-10 pl-10"
          placeholder="Street, intersection or stop number"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKey}
        />
        {text && (
          <button
            type="button"
            className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            aria-label="Clear the search"
            onClick={() => {
              setText("");
              input.current?.focus();
            }}
          >
            <CloseIcon width={16} height={16} />
          </button>
        )}
      </div>
      {/* In the flow (not floating), so it works inside cards and panels alike. */}
      <ul id={listId} role="listbox" aria-label="Matching stops" className={open ? "grid gap-0.5 rounded-xl border border-line bg-surface p-1 shadow-sm" : "hidden"}>
        {matches.map((s, i) => (
          <li
            key={s[0]}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            className="grid min-h-11 cursor-pointer content-center rounded-lg px-3 py-1 aria-selected:bg-sunk"
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(i)}
            onClick={() => pick(s)}
          >
            <span className="font-medium">{s[2]}</span>
            <span className="text-xs text-muted">{stopLine(s)}</span>
          </li>
        ))}
      </ul>
      {text.trim() && !open && <p className="text-sm text-muted">No stop matches “{text.trim()}”.</p>}
      {!text.trim() && children}
      <p className="sr-only" aria-live="polite">
        {text.trim() ? `${matches.length} stop${matches.length === 1 ? "" : "s"} found` : ""}
      </p>
    </div>
  );
}

/** A bus stop's arrivals block: the live note, then the rows, or why there are none. */
export function StopArrivals({
  view,
  error,
  nowMs,
  routes,
  onRoute,
}: {
  view: BusStopView | null;
  error: boolean;
  nowMs: number;
  routes: BusRouteSummary[];
  onRoute?: (route: string, el: HTMLElement) => void;
}) {
  if (!view) return <p className="text-sm text-ink/80">{error ? "The schedule isn’t available right now. It tries again in 30 seconds." : "Loading…"}</p>;
  if (!view.stop.boarding) return <p className="text-sm text-ink/80">Drop-off only: buses let people off here but don’t pick up.</p>;
  const upcoming = view.groups.filter((g) => g.arrivals.some((a) => a.time >= nowMs - 30_000));
  return (
    <div className="grid gap-2">
      {upcoming.length ? (
        <ArrivalList groups={upcoming} nowMs={nowMs} routes={routes} onRoute={onRoute} />
      ) : (
        <p className="text-sm text-ink/80">No buses are scheduled here in the next 7 days.</p>
      )}
      <LiveNote live={view.live} hasLive={upcoming.some((g) => g.arrivals.some((a) => a.live))} />
    </div>
  );
}
