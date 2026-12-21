"use client";

import { useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { useRef, useState, type MouseEvent } from "react";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@/components/icons";
import { CappedDots } from "@/components/CappedDots";
import { useSwipe } from "@/lib/useSwipe";
import { SlidePanel } from "@/components/SlidePanel";
import { Toast } from "@/components/Toast";
import { AlertIcon, WeatherIcon } from "@/components/weather/WeatherIcon";
import { sceneTheme, WeatherScene } from "@/components/weather/WeatherScene";
import { dayKey, useNow } from "@/lib/useNow";
import { useTrips } from "@/lib/trips";
import { useWeather, useWeatherEntries, type WeatherCity, type WeatherEntry } from "@/lib/weather";
import { activeAlerts, clockAt, conditionLabel, currentCondition, deg, nextDays, severityLabel, wallTime } from "@/lib/weatherModel";
import { AddCity } from "./weather/AddCity";
import { CityDetail } from "./weather/CityDetail";
import { CityList } from "./weather/CityList";

/**
 * The glance: one city at a time over an illustrated sky for its weather. Current location (or
 * Home) first, today's trip city next, then saved cities A–Z; arrows and dots move between them
 * (no auto-cycling). Tapping the card opens that city's detail; "View cities" opens the list.
 */
export function WeatherWidget() {
  const now = useNow();
  const today = now ? dayKey(now) : null;
  const { trips } = useTrips();
  const { entries, location, add, remove, restore } = useWeatherEntries(trips, today);

  const [selected, setSelected] = useState<string | null>(null);
  const index = Math.max(0, entries.findIndex((e) => e.id === selected));
  const entry = entries[index];

  const openerRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [cityId, setCityId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removed, setRemoved] = useState<{ city: WeatherCity; index: number } | null>(null);
  const panelEntry = entries.find((e) => e.id === cityId) ?? null;

  function openPanel(opener: HTMLElement, view: { cityId: string | null; add?: boolean }) {
    openerRef.current = opener;
    setCityId(view.cityId);
    setAdding(!!view.add);
    setOpen(true);
  }

  function onCardClick(e: MouseEvent) {
    if (!entry || (e.target as Element).closest("a, button")) return;
    openPanel(e.currentTarget as HTMLElement, { cityId: entry.id });
  }

  function removeEntry(e: WeatherEntry) {
    if (!e.savedId) return;
    const r = remove(e.savedId);
    if (r) setRemoved(r);
    if (cityId === e.id) setCityId(null);
  }

  const step = (d: number) => setSelected(entries[(index + d + entries.length) % entries.length].id);

  return (
    <>
      {now && entry ? (
        <Card
          entry={entry}
          now={now}
          count={entries.length}
          index={index}
          names={entries.map((e) => e.name)}
          onStep={step}
          onClick={onCardClick}
          onViewCities={(el) => openPanel(el, { cityId: null })}
          onAddCity={(el) => openPanel(el, { cityId: null, add: true })}
        />
      ) : (
        <div className="min-h-64 flex-1 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold">Weather</h2>
            <WidgetSettingsButton />
          </div>
        </div>
      )}

      {now && (
        <SlidePanel
          open={open}
          onClose={() => setOpen(false)}
          title={panelEntry?.name ?? "Weather"}
          back={panelEntry ? { label: "All cities", onClick: () => setCityId(null) } : undefined}
          mainKey={panelEntry ? `city:${panelEntry.id}` : "list"}
          closeLabel="Close weather"
          returnFocusRef={openerRef}
          size="md"
          sub={
            adding
              ? {
                  key: "add",
                  title: "Add city",
                  content: (
                    <AddCity
                      onAdd={(p) => {
                        const id = add(p);
                        setAdding(false);
                        setCityId(id);
                        setSelected(id);
                      }}
                    />
                  ),
                }
              : null
          }
          onBack={() => setAdding(false)}
        >
          {panelEntry ? (
            <CityDetail entry={panelEntry} now={now} onRemove={panelEntry.savedId ? () => removeEntry(panelEntry) : undefined} />
          ) : (
            <CityList entries={entries} now={now} location={location} onOpen={setCityId} onAdd={() => setAdding(true)} onRemove={removeEntry} />
          )}
        </SlidePanel>
      )}

      {removed && (
        <Toast
          id={removed.city.id}
          message={`Stopped tracking ${removed.city.name}`}
          actionLabel="Undo"
          onAction={() => {
            restore(removed.city, removed.index);
            setRemoved(null);
          }}
          onDismiss={() => setRemoved(null)}
        />
      )}
    </>
  );
}

interface CardProps {
  entry: WeatherEntry;
  now: Date;
  count: number;
  index: number;
  names: string[];
  onStep: (d: number) => void;
  onClick: (e: MouseEvent) => void;
  onViewCities: (el: HTMLElement) => void;
  onAddCity: (el: HTMLElement) => void;
}

function Card({ entry, now, count, index, names, onStep, onClick, onViewCities, onAddCity }: CardProps) {
  const swipe = useSwipe(count, onStep);
  const { data, error } = useWeather(entry.coords);
  const c = data?.current;
  const condition = c ? currentCondition(c) : null;
  const tz = entry.timezone ?? data?.timezone;
  const today = tz ? wallTime(now, tz).slice(0, 10) : null;
  const day = data && today ? nextDays(data.daily, today, 1)[0] : undefined;
  const alerts = data ? activeAlerts(data.alerts, now.getTime()) : [];
  const theme = sceneTheme(c?.isDay ?? true);
  useTileSummary(c && condition ? `${entry.name} · ${deg(c.temp)} ${conditionLabel(condition, c.isDay, c.code)}` : entry.name);

  return (
    <div
      className={`@container relative flex min-h-64 flex-1 cursor-pointer flex-col ${theme.className}`}
      data-theme={"data-theme" in theme ? theme["data-theme"] : undefined}
      onClick={onClick}
      {...swipe}
    >
      {condition && c && <WeatherScene condition={condition} isDay={c.isDay} />}
      <div className="relative flex flex-1 flex-col gap-3 p-5">
        {/* A narrow card (25% on desktop) puts the badge and buttons under the title, never over it. */}
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-2">
          <div className="min-w-0 flex-auto">
            <h2 className="font-display text-lg font-bold">Weather</h2>
            <p className="truncate text-sm text-muted">{[entry.detail, tz && clockAt(now, tz)].filter(Boolean).join(" · ")}</p>
          </div>
          {/* The alert badge, then the settings pencil beside it (never on top of it). */}
          <div className="ml-auto flex shrink-0 items-center gap-3">
            {alerts[0] && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-bg/70 py-1 pr-2.5 pl-1 text-sm font-medium">
                <AlertIcon kind={alerts[0].kind} severity={alerts[0].severity} size={24} />
                {severityLabel(alerts[0].severity)}
                {alerts.length > 1 && ` +${alerts.length - 1}`}
                <span className="sr-only">: {alerts.map((a) => a.title).join(", ")}</span>
              </span>
            )}
            <WidgetSettingsButton />
          </div>
        </div>

        {/* A narrow card (25% on desktop): the icon above the city, so the name has the whole width. */}
        <div
          key={entry.id}
          data-swipe-follow
          className="flex flex-1 items-center justify-between gap-3 motion-safe:animate-[slide-in_400ms_ease-out] @max-xs:flex-col-reverse @max-xs:items-start @max-xs:justify-center"
        >
          <div className="min-w-0">
            <p className="truncate font-display text-2xl leading-tight font-bold">{entry.name}</p>
            {c && condition ? (
              <>
                <p className="font-display text-6xl leading-none font-bold tabular-nums">{deg(c.temp)}</p>
                <p className="mt-1 text-sm font-medium">
                  {conditionLabel(condition, c.isDay, c.code)}
                  {day && (
                    <span className="text-muted tabular-nums">
                      {" "}
                      · H:{deg(day.max)} L:{deg(day.min)}
                    </span>
                  )}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">{error ? "Couldn't load the weather. It tries again in a minute." : "Loading…"}</p>
            )}
          </div>
          {condition && c && <WeatherIcon condition={condition} isDay={c.isDay} size={72} className="shrink-0 drop-shadow-sm @max-xs:size-14" />}
        </div>

        {/* A narrow card (a phone, or 25% on desktop): arrows and dots get their own row above the
            buttons. Wider: one line. On desktop a narrow card shrinks "Add city" to its + icon. */}
        <div className="-mb-1 flex flex-wrap items-center justify-between gap-x-2 @[25rem]:flex-nowrap @[25rem]:gap-x-1">
          <button
            type="button"
            className="btn-ghost -ml-2 min-h-11 font-medium whitespace-nowrap"
            aria-haspopup="dialog"
            onClick={(e) => {
              e.stopPropagation();
              onViewCities(e.currentTarget);
            }}
          >
            View cities
          </button>
          {count > 1 && (
            <div className="order-first flex w-full items-center justify-center @[25rem]:order-none @[25rem]:w-auto">
              <button
                type="button"
                className="icon-btn size-9 text-ink lg:size-8"
                aria-label="Previous city"
                onClick={(e) => {
                  e.stopPropagation();
                  onStep(-1);
                }}
              >
                <ChevronLeftIcon width={18} height={18} />
              </button>
              <CappedDots items={names} index={index} />
              <button
                type="button"
                className="icon-btn size-9 text-ink lg:size-8"
                aria-label="Next city"
                onClick={(e) => {
                  e.stopPropagation();
                  onStep(1);
                }}
              >
                <ChevronRightIcon width={18} height={18} />
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn inline-flex shrink-0 items-center gap-1.5 bg-bg/70 py-1.5 font-medium whitespace-nowrap lg:@max-[24rem]:px-2.5"
            aria-label="Add city"
            aria-haspopup="dialog"
            onClick={(e) => {
              e.stopPropagation();
              onAddCity(e.currentTarget);
            }}
          >
            <PlusIcon width={18} height={18} />
            <span className="lg:@max-[24rem]:hidden">Add city</span>
          </button>
        </div>
      </div>
    </div>
  );
}
