"use client";

import { ChevronRightIcon, CloseIcon, PlusIcon } from "@/components/icons";
import { AlertIcon, WeatherIcon } from "@/components/weather/WeatherIcon";
import { useWeather, type LocationStatus, type WeatherEntry } from "@/lib/weather";
import { activeAlerts, clockAt, conditionLabel, currentCondition, deg, nextDays, severityLabel, wallTime } from "@/lib/weatherModel";

interface Props {
  entries: WeatherEntry[];
  now: Date;
  location: { status: LocationStatus; enable: () => void; disable: () => void };
  onOpen: (id: string) => void;
  onAdd: () => void;
  onRemove: (entry: WeatherEntry) => void;
}

/** Every city the widget shows, in its order. Saved cities can be removed (with Undo). */
export function CityList({ entries, now, location, onOpen, onAdd, onRemove }: Props) {
  return (
    <div className="grid gap-3 px-2 pb-4">
      <ul className="grid gap-1" aria-label="Cities">
        {entries.map((e) => (
          <li key={e.id} className="flex items-center gap-1">
            <CityRow entry={e} now={now} onOpen={() => onOpen(e.id)} />
            {e.savedId && (
              <button type="button" className="icon-btn" aria-label={`Stop tracking ${e.name}`} onClick={() => onRemove(e)}>
                <CloseIcon width={18} height={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <LocationNote {...location} />
      {/* Always reachable, however long the list: pinned to the bottom of the panel. */}
      <div className="sticky bottom-0 -mx-2 bg-bg/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] backdrop-blur">
        <button type="button" className="btn btn-primary inline-flex items-center gap-1.5" onClick={onAdd}>
          <PlusIcon width={18} height={18} /> Add city
        </button>
      </div>
    </div>
  );
}

function CityRow({ entry, now, onOpen }: { entry: WeatherEntry; now: Date; onOpen: () => void }) {
  const { data, error } = useWeather(entry.coords);
  const tz = entry.timezone ?? data?.timezone;
  const today = tz ? wallTime(now, tz).slice(0, 10) : null;
  const day = data && today ? nextDays(data.daily, today, 1)[0] : undefined;
  const condition = data ? currentCondition(data.current) : null;
  const alerts = data ? activeAlerts(data.alerts, now.getTime()) : [];
  const top = alerts[0];
  return (
    <button type="button" className="menu-row min-w-0 flex-1" data-city-id={entry.id} onClick={onOpen}>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex items-center gap-2">
          <span className="truncate font-medium">{entry.name}</span>
          {top && (
            <span className="inline-flex shrink-0 items-center gap-1">
              <AlertIcon kind={top.kind} severity={top.severity} size={20} />
              <span className="sr-only">
                {alerts.length} weather alert{alerts.length > 1 ? "s" : ""}: {severityLabel(top.severity)}, {top.title}
              </span>
            </span>
          )}
        </span>
        <span className="truncate text-sm text-muted">{[entry.detail, tz && clockAt(now, tz)].filter(Boolean).join(" · ")}</span>
      </span>
      {data && condition ? (
        <span className="flex shrink-0 items-center gap-2">
          <WeatherIcon condition={condition} isDay={data.current.isDay} size={28} />
          <span className="sr-only">{conditionLabel(condition, data.current.isDay, data.current.code)}</span>
          <span className="grid justify-items-end">
            <span className="font-display text-xl font-bold tabular-nums">{deg(data.current.temp)}</span>
            {day && (
              <span className="text-xs text-muted tabular-nums">
                H:{deg(day.max)} L:{deg(day.min)}
              </span>
            )}
          </span>
        </span>
      ) : (
        <span className="shrink-0 text-sm text-muted">{error ? "Unavailable" : "…"}</span>
      )}
      <ChevronRightIcon className="shrink-0 text-muted" width={18} height={18} />
    </button>
  );
}

function LocationNote({ status, enable, disable }: Props["location"]) {
  if (status === "on") {
    return (
      <p className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted">
        Using this device&apos;s location.
        <button type="button" className="btn-ghost min-h-11 text-sm font-medium" onClick={disable}>
          Stop using my location
        </button>
      </p>
    );
  }
  const note =
    status === "locating"
      ? "Finding your location…"
      : status === "denied"
        ? "Location is blocked for this site in the browser, so Home is shown."
        : status === "unavailable"
          ? "Couldn't get your location, so Home is shown."
          : "Showing Home. Your location is only used if you turn it on.";
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted">
      <p role="status">{note}</p>
      {status !== "locating" && (
        <button type="button" className="btn min-h-11 text-sm font-medium" onClick={enable}>
          {status === "off" ? "Use my location" : "Try again"}
        </button>
      )}
      {status !== "off" && status !== "locating" && (
        <button type="button" className="btn-ghost min-h-11 text-sm" onClick={disable}>
          Turn off
        </button>
      )}
    </div>
  );
}
