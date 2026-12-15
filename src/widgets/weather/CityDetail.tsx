"use client";

import { useState } from "react";
import { TrashIcon } from "@/components/icons";
import { AlertIcon } from "@/components/weather/WeatherIcon";
import { WeatherIcon } from "@/components/weather/WeatherIcon";
import { sceneTheme, WeatherScene } from "@/components/weather/WeatherScene";
import { useWeather, type WeatherEntry } from "@/lib/weather";
import {
  activeAlerts,
  clockAt,
  compass,
  conditionLabel,
  conditionOf,
  currentCondition,
  dayName,
  deg,
  instantAt,
  nextDays,
  nextHours,
  severityLabel,
  uvLabel,
  wallClock,
  wallTime,
  type DayWeather,
  type WeatherAlert,
  type WeatherResponse,
} from "@/lib/weatherModel";

interface Props {
  entry: WeatherEntry;
  now: Date;
  onRemove?: () => void;
}

/** One city: header over its scene, alerts, next 24 hours, 7 days, and the details grid. */
export function CityDetail({ entry, now, onRemove }: Props) {
  const { data, error } = useWeather(entry.coords);
  if (!data) {
    return <p className="px-2 py-6 text-muted">{error ? "Couldn't load the weather. It tries again in a minute." : "Loading…"}</p>;
  }
  const tz = entry.timezone ?? data.timezone;
  const wall = wallTime(now, tz);
  const alerts = activeAlerts(data.alerts, now.getTime());
  return (
    <div className="grid gap-5 px-2 pb-4">
      <Header entry={entry} data={data} clock={clockAt(now, tz)} today={wall.slice(0, 10)} />
      {alerts.length > 0 && <Alerts alerts={alerts} tz={tz} />}
      <Hourly data={data} wall={wall} />
      <Daily data={data} today={wall.slice(0, 10)} />
      <Details data={data} wall={wall} />
      {data.alerts === null && <p className="text-xs text-muted">Weather alerts aren&apos;t available right now.</p>}
      <p className="text-xs text-muted">
        Forecast: Open-Meteo{data.alerts !== null && " · Alerts: WeatherAPI.com"}
      </p>
      {onRemove && (
        <div className="border-t border-line pt-4">
          <button type="button" className="btn btn-destructive" onClick={onRemove}>
            <TrashIcon width={18} height={18} className="text-warn" /> Remove {entry.name}
          </button>
        </div>
      )}
    </div>
  );
}

function Header({ entry, data, clock, today }: { entry: WeatherEntry; data: WeatherResponse; clock: string; today: string }) {
  const c = data.current;
  const condition = currentCondition(c);
  const day = nextDays(data.daily, today, 1)[0];
  const theme = sceneTheme(c.isDay);
  return (
    <figure className={`relative overflow-hidden rounded-xl ${theme.className}`} data-theme={"data-theme" in theme ? theme["data-theme"] : undefined}>
      <WeatherScene condition={condition} isDay={c.isDay} />
      <figcaption className="relative grid justify-items-center gap-0.5 px-4 pt-6 pb-5 text-center">
        <span className="text-sm font-medium text-muted">
          {[entry.detail, clock].filter(Boolean).join(" · ")}
        </span>
        <span className="font-display text-6xl font-bold tabular-nums">{deg(c.temp)}</span>
        <span className="flex items-center gap-1.5 font-medium">
          <WeatherIcon condition={condition} isDay={c.isDay} size={22} />
          {conditionLabel(condition, c.isDay, c.code)}
        </span>
        {day && (
          <span className="text-sm text-muted tabular-nums">
            H:{deg(day.max)} L:{deg(day.min)} · Feels like {deg(c.feelsLike)}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

function Alerts({ alerts, tz }: { alerts: WeatherAlert[]; tz: string }) {
  return (
    <section aria-label="Weather alerts" className="grid gap-2">
      {alerts.map((a) => (
        <AlertCard key={a.id} alert={a} tz={tz} />
      ))}
    </section>
  );
}

function AlertCard({ alert: a, tz }: { alert: WeatherAlert; tz: string }) {
  const [open, setOpen] = useState(false);
  const range = [a.effective && instantAt(a.effective, tz), a.expires && `until ${instantAt(a.expires, tz)}`].filter(Boolean).join(" · ");
  return (
    <details className="rounded-xl border border-line bg-surface" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-start gap-3 rounded-xl p-3 focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <AlertIcon kind={a.kind} severity={a.severity} />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-medium">{a.title}</span>
          <span className="text-sm text-muted">
            {severityLabel(a.severity)}
            {range && ` · ${range}`}
          </span>
        </span>
        <span className="mt-0.5 shrink-0 text-sm text-accent">{open ? "Less" : "More"}</span>
      </summary>
      <div className="grid gap-2 px-3 pb-3 text-sm">
        {a.description && <p className="whitespace-pre-line">{a.description}</p>}
        {a.instruction && <p className="whitespace-pre-line">{a.instruction}</p>}
        {a.areas && <p className="text-muted">Areas: {a.areas}</p>}
        {a.agency && <p className="text-muted">Issued by {a.agency}</p>}
      </div>
    </details>
  );
}

function Hourly({ data, wall }: { data: WeatherResponse; wall: string }) {
  const hours = nextHours(data.hourly, wall);
  if (!hours.length) return null;
  return (
    <section aria-labelledby="wx-hourly" className="grid gap-2">
      <h3 id="wx-hourly" className="label px-1">
        Next 24 hours
      </h3>
      <ul className="-mx-2 flex gap-1 overflow-x-auto px-2 pb-1 [scrollbar-width:thin]">
        {hours.map((h, i) => {
          const condition = conditionOf(h.code);
          return (
            <li key={h.time} className="grid min-w-14 justify-items-center gap-1 rounded-lg bg-surface px-2 py-2.5 text-center">
              <span className="text-xs font-medium whitespace-nowrap text-muted">{i === 0 ? "Now" : wallClock(h.time, { hour: "numeric" })}</span>
              <WeatherIcon condition={condition} isDay={h.isDay} size={26} />
              <span className="sr-only">{conditionLabel(condition, h.isDay, h.code)}</span>
              <span className="h-4 text-xs font-medium text-accent tabular-nums">{h.pop >= 10 ? `${h.pop}%` : ""}</span>
              <span className="font-medium tabular-nums">{deg(h.temp)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Daily({ data, today }: { data: WeatherResponse; today: string }) {
  const days = nextDays(data.daily, today);
  if (!days.length) return null;
  const lo = Math.min(...days.map((d) => d.min));
  const hi = Math.max(...days.map((d) => d.max));
  return (
    <section aria-labelledby="wx-daily" className="grid gap-2">
      <h3 id="wx-daily" className="label px-1">
        7-day forecast
      </h3>
      <ul className="grid divide-y divide-line rounded-xl bg-surface px-3">
        {days.map((d) => (
          <DayRow key={d.date} day={d} today={today} lo={lo} hi={hi} current={d.date === today ? data.current.temp : undefined} />
        ))}
      </ul>
    </section>
  );
}

function DayRow({ day, today, lo, hi, current }: { day: DayWeather; today: string; lo: number; hi: number; current?: number }) {
  const condition = conditionOf(day.code, day.windMax, day.gustMax);
  const span = Math.max(1, hi - lo);
  const left = ((day.min - lo) / span) * 100;
  const right = ((hi - day.max) / span) * 100;
  const dot = current === undefined ? null : Math.min(100, Math.max(0, ((current - lo) / span) * 100));
  return (
    <li className="grid grid-cols-[3.25rem_2.25rem_2.5rem_2.25rem_minmax(3rem,1fr)_2.25rem] items-center gap-x-2 py-2.5">
      <span className="font-medium">{dayName(day.date, today)}</span>
      <WeatherIcon condition={condition} size={24} />
      <span className="text-xs font-medium text-accent tabular-nums">{day.pop >= 10 ? `${day.pop}%` : ""}</span>
      <span className="text-right text-muted tabular-nums">
        <span className="sr-only">{conditionLabel(condition, true, day.code)}, low </span>
        {deg(day.min)}
      </span>
      <span className="relative h-1.5 rounded-full bg-sunk" aria-hidden="true">
        {/* The week's scale, cool to warm; each day shows its own slice of it. */}
        <span
          className="absolute inset-0 rounded-full bg-[linear-gradient(to_right,var(--accent),var(--sun-fill))]"
          style={{ clipPath: `inset(0 ${right}% 0 ${left}% round 999px)` }}
        />
        {dot !== null && (
          <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink" style={{ left: `${dot}%` }} />
        )}
      </span>
      <span className="font-medium tabular-nums">
        <span className="sr-only">high </span>
        {deg(day.max)}
      </span>
    </li>
  );
}

function Details({ data, wall }: { data: WeatherResponse; wall: string }) {
  const c = data.current;
  const today = wall.slice(0, 10);
  const [day, tomorrow] = nextDays(data.daily, today, 2);
  const feel = c.feelsLike - c.temp;
  const sun =
    day && wall < day.sunrise
      ? { label: "Sunrise", at: day.sunrise, other: `Sunset ${wallClock(day.sunset)}` }
      : day && wall < day.sunset
        ? { label: "Sunset", at: day.sunset, other: `Sunrise was ${wallClock(day.sunrise)}` }
        : tomorrow
          ? { label: "Sunrise", at: tomorrow.sunrise, other: `Tomorrow · sunset ${wallClock(tomorrow.sunset)}` }
          : null;
  const uv = c.isDay ? c.uv : (day?.uvMax ?? 0);
  return (
    <section aria-labelledby="wx-details" className="grid gap-2">
      <h3 id="wx-details" className="label px-1">
        Details
      </h3>
      <dl className="grid grid-cols-2 gap-2">
        <Tile label="Feels like" value={deg(c.feelsLike)}>
          {feel <= -2 ? "Wind makes it feel colder." : feel >= 2 ? "Humidity makes it feel warmer." : "Close to the actual temperature."}
        </Tile>
        <Tile label="Wind" value={`${Math.round(c.windSpeed)} km/h`}>
          <span className="inline-flex items-center gap-1">
            <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" style={{ rotate: `${c.windDir + 180}deg` }} className="text-accent">
              <path d="M12 3v18M6 9l6-6 6 6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            From the {compass(c.windDir)} · gusts {Math.round(c.windGusts)} km/h
          </span>
        </Tile>
        <Tile label="Humidity" value={`${Math.round(c.humidity)}%`} />
        <Tile label="UV index" value={`${Math.round(uv)} · ${uvLabel(uv)}`}>
          <span className="relative mt-1 block h-1.5 rounded-full bg-[linear-gradient(to_right,var(--good),var(--warn),var(--danger))]" aria-hidden="true">
            <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink" style={{ left: `${Math.min(100, (uv / 11) * 100)}%` }} />
          </span>
          {!c.isDay && <span className="mt-1 block">Today&apos;s peak</span>}
        </Tile>
        {sun && (
          <Tile label={sun.label} value={wallClock(sun.at)}>
            {sun.other}
          </Tile>
        )}
        <Tile label="Precipitation" value={`${(day?.precipSum ?? 0).toFixed(1)} mm`}>
          Expected today{day ? ` · ${day.pop}% chance` : ""}
          {c.precip > 0 && ` · ${c.precip.toFixed(1)} mm now`}
        </Tile>
      </dl>
    </section>
  );
}

function Tile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="grid content-start gap-1 rounded-xl bg-surface p-3">
      <dt className="label">{label}</dt>
      <dd className="grid gap-1">
        <span className="font-display text-xl font-bold tabular-nums">{value}</span>
        {children && <span className="text-sm text-muted">{children}</span>}
      </dd>
    </div>
  );
}
