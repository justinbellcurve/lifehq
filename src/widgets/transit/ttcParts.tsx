"use client";

import { useTileSummary } from "@/components/dashboard/WidgetSettingsButton";
import { dateLabel, useTtcLive, useTtcStation } from "@/lib/transit";
import { wallAt } from "@/lib/transitModel";
import type { TtcAlerts, TtcStationView } from "@/lib/transitTypes";
import { badgeText, clockMinutes, directionNow, everyLabel, splitLineStatus, type LineAlert } from "@/lib/ttcModel";

/*
 * Pieces of the TTC tab shared by the card and the panel: line badges, each line's status from the
 * alerts, and a station's trains (live where trustworthy, else how often from the schedule).
 */

type Line = { id: string; color: string; name?: string };

/** The line's number in its colour (text black or white, whichever reads). */
export function LineBadge({ line, size = "md" }: { line: Line; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center rounded-md font-display font-bold ${size === "sm" ? "size-5 text-xs" : "size-6 text-sm"}`}
      style={{ background: line.color, color: badgeText(line.color) }}
    >
      {line.id}
    </span>
  );
}

/**
 * Lines with a current alert get their own row (the first alert's summary), listed first; the rest
 * share one row of badges and "No alerts" (wraps when narrow). If alerts fail to load it says so,
 * never "No alerts"; planned alerts only count once they start.
 */
export function LineStatus({ alerts, error, compact = false }: { alerts: TtcAlerts | null; error: boolean; compact?: boolean }) {
  if (!alerts) return <p className="text-sm text-muted">{error ? "Alerts are unavailable right now. Service may be affected." : "Checking service alerts…"}</p>;
  const { affected, clear } = splitLineStatus(alerts.lines, alerts.alerts);
  return (
    <ul className="grid gap-1.5" aria-label="Line status">
      {affected.map((l) => {
        const now = alerts.alerts.filter((a) => a.line === l.id && a.timing === "current");
        return (
          <li key={l.id} className="flex items-start gap-2 text-sm">
            <LineBadge line={l} size="sm" />
            <span className="sr-only">{l.name}:</span>
            <span className={`min-w-0 flex-1 font-semibold ${compact ? "truncate" : ""}`}>
              {now[0].summary}
              {now.length > 1 && <span className="font-normal text-ink/80"> · +{now.length - 1} more</span>}
            </span>
          </li>
        );
      })}
      {clear.length > 0 && (
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-clear-lines>
          <span className="flex flex-wrap gap-1">
            {clear.map((l) => (
              <span key={l.id} className="inline-flex">
                <LineBadge line={l} size="sm" />
                <span className="sr-only">Line {l.id}, no alerts</span>
              </span>
            ))}
          </span>
          <span className="text-ink/80" aria-hidden="true">
            No alerts
          </span>
        </li>
      )}
    </ul>
  );
}

/** Each line through the station, each direction: live next trains, else how often; last train late in the evening; first train overnight. */
export function StationTrains({
  station,
  lines,
  nowMs,
  today,
  alerts = [],
}: {
  station: string;
  lines: Line[];
  nowMs: number;
  today: string;
  alerts?: (LineAlert & { timing: string })[];
}) {
  const view = useTtcStation(station, today);
  const live = useTtcLive(station, today);
  if (!view.data) return <p className="text-sm text-muted">{view.error ? "This station's trains aren't available right now." : "Loading…"}</p>;
  return <Platforms view={view.data} live={live.data?.trains ?? []} lines={lines} nowMs={nowMs} alerts={alerts} />;
}

function Platforms({
  view,
  live,
  lines,
  nowMs,
  alerts,
}: {
  view: TtcStationView;
  live: { line: string; dir: number; times: number[] }[];
  lines: Line[];
  nowMs: number;
  alerts: (LineAlert & { timing: string })[];
}) {
  const wall = wallAt(nowMs);
  const nowS = Math.floor(nowMs / 1000);
  const byLine = [...new Set(view.platforms.map((p) => p.line))].sort((a, b) => Number(a) - Number(b));
  const slug = view.station.id.slice(4);
  // The collapsed card's line (phones): the first direction's service, from the schedule (live times
  // wait while collapsed).
  const first = byLine.length ? view.platforms.filter((p) => p.line === byLine[0]).sort((a, b) => a.dir - b.dir)[0] : undefined;
  const firstNow = first && directionNow((d) => first.days[d] ?? null, wall.date, wall.minutes);
  useTileSummary(
    first && firstNow
      ? `${view.station.name}: Line ${first.line} toward ${first.toward}, ${firstNow.state === "open" ? everyLabel(firstNow.band).toLowerCase() : "closed"}`
      : view.station.name,
  );
  return (
    <div className="grid gap-3">
      {!view.covers && view.starts && (
        <p className="text-sm font-medium">
          Schedule starts {dateLabel(view.starts)}. {live.length ? "Live times show where available." : "Until then, check service before you go."}
        </p>
      )}
      {byLine.map((id) => {
        const line = lines.find((l) => l.id === id) ?? { id, color: "#555555" };
        const here = alerts.filter((a) => a.line === id && a.timing === "current" && a.stations.includes(slug));
        return (
          <section key={id} className="grid gap-1.5" aria-label={line.name ?? `Line ${id}`}>
            {view.platforms
              .filter((p) => p.line === id)
              .sort((a, b) => a.dir - b.dir)
              .map((p) => {
                const times = live.find((t) => t.line === id && t.dir === p.dir)?.times;
                const now = directionNow((d) => p.days[d] ?? null, wall.date, wall.minutes);
                const hasSchedule = Object.values(p.days).some(Boolean);
                // Before the first schedule starts there's nothing for today: say so, not "Closed".
                const noneToday = !view.covers && !p.days[wall.date] && !p.days[Object.keys(p.days)[0]];
                return (
                  <div key={p.dir} className="flex items-start gap-2.5">
                    <LineBadge line={line} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold leading-6">Toward {p.toward}</p>
                      {times ? (
                        <p className="text-sm">
                          <span className="mr-1.5 rounded-full bg-ink px-1.5 py-0.5 text-[0.7rem] font-bold tracking-wide text-bg uppercase">Live</span>
                          {times.map((t) => Math.max(0, Math.round((t - nowS) / 60))).join(", ")} min
                        </p>
                      ) : !hasSchedule || noneToday ? (
                        <p className="text-sm text-ink/80">{view.covers ? "No trains in the schedule" : "No live times right now"}</p>
                      ) : now.state === "open" ? (
                        <p className="text-sm text-ink/80">{everyLabel(now.band)}</p>
                      ) : (
                        <p className="text-sm">
                          <span className="font-semibold">Closed</span>
                          {now.next && (
                            <span className="text-ink/80">
                              {" · "}First train {now.next.serviceDate === wall.date ? "" : `${dateLabel(now.next.serviceDate).split(",")[0]} `}
                              {clockMinutes(now.next.minutes)}
                            </span>
                          )}
                        </p>
                      )}
                      {now.state === "open" && now.showLast && <p className="text-sm text-ink/80">Last train {clockMinutes(now.last)}</p>}
                    </div>
                  </div>
                );
              })}
            {here.map((a) => (
              <p key={a.id} className="ml-8.5 text-sm font-medium">
                {a.summary}
              </p>
            ))}
          </section>
        );
      })}
    </div>
  );
}

/** "Now until Thu, Dec 17, 5:30 a.m." / "Sat, Dec 19, 11:00 p.m. to Sun, Dec 20, 5:30 a.m." */
export function alertWhen(a: LineAlert & { timing: "current" | "planned" }): string | null {
  const fmt = (s: number) => {
    const w = wallAt(s * 1000);
    return `${dateLabel(w.date)}, ${clockMinutes(w.minutes)}`;
  };
  if (a.timing === "current") return a.end ? `Until ${fmt(a.end)}` : null;
  return a.start ? `${fmt(a.start)}${a.end ? ` to ${fmt(a.end)}` : ""}` : null;
}
