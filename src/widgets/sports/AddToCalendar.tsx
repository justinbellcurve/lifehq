"use client";

import { useState, useSyncExternalStore } from "react";
import { CheckIcon, CopyIcon, ExternalIcon } from "@/components/icons";
import { buildCalendar, calendarFeedPath, calendarFileName, calendarGames } from "@/lib/ics";
import { useTeamGames } from "@/lib/sports";
import { leagueOf, type FollowedTeam } from "@/lib/sportsModel";

const noop = () => () => {};
/** This page's origin ("https://…"), or null while server rendering. */
const useOrigin = () =>
  useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => null,
  );

/**
 * Add a team's games to a calendar: subscribe to its feed (the calendar app re-checks it, so moved
 * games update) in Google, Outlook.com or Apple Calendar, or copy the link; or download a one-time
 * .ics of the upcoming games. No sign-in with Google or Microsoft: they fetch the public feed.
 */
export function AddToCalendar({ team, now }: { team: FollowedTeam; now: Date }) {
  const { games, loading, error } = useTeamGames(team, now);
  const origin = useOrigin();
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);

  const feed = origin ? origin + calendarFeedPath(team) : "";
  // Google and Outlook fetch the feed from their servers: they can't reach localhost or plain http.
  const secure = !!origin && origin.startsWith("https://");
  const webcal = feed.replace(/^https?:/, "webcal:");
  const name = `${team.name} (${leagueOf(team.league).short})`;
  const subscribe = [
    { label: "Google Calendar", href: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`, external: true },
    {
      label: "Outlook.com",
      href: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(feed)}&name=${encodeURIComponent(name)}`,
      external: true,
    },
    { label: "Apple Calendar", href: webcal, external: false },
  ];

  const upcoming = calendarGames({ games, now: now.getTime(), kind: "download" });

  async function copy() {
    try {
      await navigator.clipboard.writeText(feed);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  }

  function download() {
    const ics = buildCalendar({ team, games, now: Date.now(), kind: "download" });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = calendarFileName(team);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const option = "menu-row border border-line";
  return (
    <div className="grid gap-6 px-2 pb-4">
      <section aria-labelledby="cal-subscribe" className="grid gap-2">
        <div className="grid gap-0.5 px-1">
          <h4 id="cal-subscribe" className="font-display text-lg font-bold">
            Subscribe
          </h4>
          <p className="text-sm text-muted">Stays up to date: when a game moves, your calendar follows.</p>
        </div>
        {!secure && (
          <p role="note" className="rounded-lg bg-warn/12 px-3 py-2 text-sm text-ink">
            Subscribing works on the live site (https). Calendar apps can&apos;t reach {origin ?? "this address"}. Download works here.
          </p>
        )}
        <ul className="grid gap-1.5">
          {subscribe.map((s) => (
            <li key={s.label}>
              {secure ? (
                <a className={option} href={s.href} {...(s.external && { target: "_blank", rel: "noopener noreferrer" })}>
                  <span className="flex-1 font-medium">{s.label}</span>
                  <ExternalIcon className="shrink-0 text-muted" width={18} height={18} />
                  {s.external && <span className="sr-only"> (opens in a new tab)</span>}
                </a>
              ) : (
                <button type="button" className={`${option} cursor-not-allowed opacity-50 hover:bg-transparent`} disabled>
                  <span className="flex-1 font-medium">{s.label}</span>
                </button>
              )}
            </li>
          ))}
          <li>
            <button type="button" className={`${option} ${secure ? "" : "cursor-not-allowed opacity-50 hover:bg-transparent"}`} disabled={!secure} onClick={copy}>
              <span className="flex-1 font-medium">{copied === "ok" ? "Link copied" : "Copy link"}</span>
              {copied === "ok" ? <CheckIcon className="shrink-0 text-accent" width={18} height={18} /> : <CopyIcon className="shrink-0 text-muted" width={18} height={18} />}
            </button>
          </li>
        </ul>
        <p role="status" className="px-1 text-sm text-muted">
          {copied === "ok" ? "Paste it into any calendar app that subscribes by URL." : copied === "failed" ? "Couldn't copy. Select the link below and copy it." : ""}
        </p>
        {secure && (
          <input
            className="field font-mono text-xs"
            readOnly
            value={feed}
            aria-label="Calendar feed link"
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </section>

      <section aria-labelledby="cal-download" className="grid gap-2">
        <div className="grid gap-0.5 px-1">
          <h4 id="cal-download" className="font-display text-lg font-bold">
            Download .ics
          </h4>
          <p className="text-sm text-muted">A one-time copy of the upcoming games. It won&apos;t change when games move.</p>
        </div>
        <button type="button" className="btn justify-self-start font-medium" disabled={!upcoming.length} onClick={download}>
          Download {upcoming.length ? `${upcoming.length} game${upcoming.length === 1 ? "" : "s"}` : ".ics"}
        </button>
        {!upcoming.length && (
          <p className="px-1 text-sm text-muted">{loading ? "Loading games…" : error ? "Couldn't load games." : "No upcoming games to download."}</p>
        )}
      </section>
    </div>
  );
}
