"use client";

import { useTileCollapsed, useTileSummary, WidgetSettingsButton } from "@/components/dashboard/WidgetSettingsButton";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { PlusIcon } from "@/components/icons";
import { SlideDots } from "@/components/SlideDots";
import { SlidePanel } from "@/components/SlidePanel";
import { TeamLogo } from "@/components/sports/TeamLogo";
import { Toast } from "@/components/Toast";
import { useFollowedTeams, useTeamGames } from "@/lib/sports";
import { gameDate, gameWhen, leagueOf, liveStatus, outcome, scoreLine, sides, teamKey, type FollowedTeam, type Game, type LeagueId } from "@/lib/sportsModel";
import { useNow } from "@/lib/useNow";
import { wrapIndex } from "@/lib/swipe";
import { CARD_FADE, CARD_SLIDE_MS, useSlideshow, useSlideshowPause } from "@/lib/useSlideshow";
import { useSwipe } from "@/lib/useSwipe";
import { AddTeam } from "./sports/AddTeam";
import { AddToCalendar } from "./sports/AddToCalendar";
import { LiveBadge, LiveScore, Opponent, OutcomeBadge, sideName, TeamBackdrop, venueAndTv } from "./sports/parts";
import { TeamList } from "./sports/TeamList";
import { TeamOverview } from "./sports/TeamOverview";

/**
 * My teams: favourite teams one at a time over their colours, cycling every 6 s (CARD_SLIDE_MS, as
 * the trip card, with the same 1 s crossfade) with dots (paused
 * while the panel is open, a mouse moves over it, or keyboard focus is in it). Each shows the live
 * score, else the next game, else the last result. Tapping the card opens that team's overview.
 * Footer: "View teams" (the list) and "Add team".
 */
export function SportsWidget() {
  const now = useNow();
  const followed = useFollowedTeams();
  const { teams } = followed;
  const favorites = teams.filter((t) => t.favorite);

  const openerRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [overview, setOverview] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addLeague, setAddLeague] = useState<LeagueId | null>(null);
  const [calendar, setCalendar] = useState(false);
  const [removed, setRemoved] = useState<{ team: FollowedTeam; index: number } | null>(null);
  const panelTeam = teams.find((t) => teamKey(t) === overview) ?? null;

  const pause = useSlideshowPause();
  const setKey = favorites.map(teamKey).join("|");
  // Collapsed on a phone: holds still, so the one-line summary (the shown team's) does too.
  const collapsed = useTileCollapsed();
  const [index, go] = useSlideshow(setKey, favorites.length, 0, open || pause.paused || collapsed, CARD_SLIDE_MS);
  const team = favorites[index] ?? null;
  useTileSummary(team ? undefined : teams.length ? "Star a team to see it here" : "Follow your teams");
  const swipe = useSwipe(favorites.length, (d) => go(wrapIndex(index, d, favorites.length)));

  function openPanel(opener: HTMLElement, view: { team?: string | null; add?: boolean }) {
    openerRef.current = opener;
    setOverview(view.team ?? null);
    setAdding(!!view.add);
    setAddLeague(null);
    setCalendar(false);
    setOpen(true);
  }

  function onCardClick(e: MouseEvent) {
    if (!team || (e.target as Element).closest("a, button")) return;
    openPanel(e.currentTarget as HTMLElement, { team: teamKey(team) });
  }

  function unfollow(key: string) {
    const r = followed.unfollow(key);
    if (r) setRemoved(r);
    if (overview === key) setOverview(null);
  }

  const button = (label: ReactNode, onClick: (el: HTMLElement) => void, primary = false, ariaLabel?: string) => (
    <button
      type="button"
      aria-label={ariaLabel}
      className={
        primary
          ? "btn btn-primary mr-2 inline-flex items-center gap-1.5 py-1.5 font-medium whitespace-nowrap"
          : "btn mr-2 inline-flex items-center gap-1.5 bg-bg/70 py-1.5 font-medium whitespace-nowrap"
      }
      aria-haspopup="dialog"
      onClick={(e) => {
        e.stopPropagation();
        onClick(e.currentTarget);
      }}
    >
      {label}
    </button>
  );
  // On a narrow card (a phone, with five dots beside it) the label shortens to "+ Add".
  const addButton = (primary = false) =>
    button(
      <>
        <PlusIcon width={18} height={18} /> Add<span className="@max-[24rem]:hidden"> team</span>
      </>,
      (el) => openPanel(el, { add: true }),
      primary,
      "Add team",
    );

  return (
    <>
      <div
        className={`on-team @container relative isolate flex flex-1 flex-col overflow-hidden ${team ? "cursor-pointer" : ""}`}
        onClick={onCardClick}
        {...pause.handlers}
      >
        {/* One layer per favourite, crossfading like the trip card's photos (still with reduced motion). */}
        {favorites.map((t) => (
          <TeamBackdrop key={teamKey(t)} team={t} className={`${CARD_FADE} ${t === team ? "opacity-100" : "opacity-0"}`} />
        ))}
        <div className="relative flex flex-1 flex-col p-5" {...swipe}>
          {/* A narrow card (25% on desktop) puts the label and buttons under the title. */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="font-display text-lg font-bold whitespace-nowrap">My teams</h2>
            {/* The league label, then the settings pencil beside it. */}
            <div className="ml-auto flex shrink-0 items-center gap-3">
              {team && <span className="label">{leagueOf(team.league).short}</span>}
              <WidgetSettingsButton />
            </div>
          </div>
          {/* At least 15rem; taller when a neighbour in the row is, with the footer at the bottom. */}
          <div className="flex min-h-60 flex-1 flex-col gap-3">
            <div className="min-h-0 flex-1" data-swipe-follow>
              {!now ? null : team ? (
                <TeamSlide key={teamKey(team)} team={team} now={now} />
              ) : teams.length ? (
                <Empty title="Star a team to see it here" text="Your favourite teams show here, one at a time." />
              ) : (
                <Empty title="Follow your teams" text="Scores, next games and results for the teams you follow." />
              )}
            </div>
            {/* The other favourites load (and watch live scores) in the background, so each slide is ready. */}
            {now && favorites.filter((t) => t !== team).map((t) => <Prefetch key={teamKey(t)} team={t} now={now} />)}

            <div className="-mx-2 flex items-center justify-between gap-2 border-t border-dashed border-line pt-2">
              <button
                type="button"
                className={`${teams.length && !favorites.length ? "btn bg-bg/70 ml-2" : "btn-ghost px-2"} inline-flex min-h-11 items-center font-medium whitespace-nowrap`}
                aria-haspopup="dialog"
                onClick={(e) => {
                  e.stopPropagation();
                  openPanel(e.currentTarget, {});
                }}
              >
                View teams
              </button>
              {favorites.length > 1 && (
                <SlideDots label="Favourite teams" items={favorites.map((t) => t.name)} index={index} onPick={go} windowed={5} />
              )}
              {addButton(!teams.length)}
            </div>
          </div>
        </div>
      </div>

      {now && (
        <SlidePanel
          open={open}
          onClose={() => setOpen(false)}
          title={panelTeam?.name ?? "My teams"}
          back={
            panelTeam
              ? {
                  label: "All teams",
                  onClick: () => {
                    setOverview(null);
                    setCalendar(false);
                  },
                }
              : undefined
          }
          mainKey={panelTeam ? `team:${teamKey(panelTeam)}` : "list"}
          closeLabel="Close my teams"
          returnFocusRef={openerRef}
          size="md"
          sub={
            adding
              ? {
                  key: addLeague ? `add:${addLeague}` : "add",
                  title: addLeague ? `${leagueOf(addLeague).short} teams` : "Add team",
                  content: <AddTeam league={addLeague} onLeague={setAddLeague} followed={followed} />,
                }
              : calendar && panelTeam
                ? { key: `calendar:${teamKey(panelTeam)}`, title: "Add to calendar", content: <AddToCalendar team={panelTeam} now={now} /> }
                : null
          }
          onBack={() => (adding ? (addLeague ? setAddLeague(null) : setAdding(false)) : setCalendar(false))}
        >
          {panelTeam ? (
            <TeamOverview
              team={panelTeam}
              now={now}
              onFavorite={(f) => followed.setFavorite(teamKey(panelTeam), f)}
              onUnfollow={() => unfollow(teamKey(panelTeam))}
              onCalendar={() => setCalendar(true)}
            />
          ) : (
            <TeamList
              followed={followed}
              onOpen={setOverview}
              onAdd={(league) => {
                setAdding(true);
                setAddLeague(league ?? null);
              }}
              onUnfollow={unfollow}
            />
          )}
        </SlidePanel>
      )}

      {removed && (
        <Toast
          id={teamKey(removed.team)}
          message={`Unfollowed ${removed.team.name}`}
          actionLabel="Undo"
          onAction={() => {
            followed.restore(removed.team, removed.index);
            setRemoved(null);
          }}
          onDismiss={() => setRemoved(null)}
        />
      )}
    </>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid h-full content-center gap-1">
      <p className="font-display text-2xl leading-tight font-bold">{title}</p>
      <p className="text-sm text-muted">{text}</p>
    </div>
  );
}

function Prefetch({ team, now }: { team: FollowedTeam; now: Date }) {
  useTeamGames(team, now);
  return null;
}

const FADE = "motion-safe:animate-[slide-in_400ms_ease-out]";

/** "vs Canadiens" / "@ Canadiens" (the collapsed summary). */
function versus(game: Game, teamId: string) {
  const { home, them } = sides(game, teamId);
  return `${home ? "vs" : "@"} ${sideName(them)}`;
}

/** One favourite team: its name and logo, then the live score, the next game, or the last result. */
function TeamSlide({ team, now }: { team: FollowedTeam; now: Date }) {
  const { view, error, loading } = useTeamGames(team, now);
  const sport = leagueOf(team.league).sport;
  const { live, next, last } = view;
  const result = last && outcome(last, team.id, sport);
  useTileSummary(
    live
      ? `${team.short} ${scoreLine(live, team.id)} ${versus(live, team.id)} · ${liveStatus(live)}`
      : next
        ? `${team.short} ${versus(next, team.id)} · ${gameWhen(next, now)}`
        : last
          ? `${team.short}: no upcoming games`
          : team.name,
  );

  return (
    <div className={`flex h-full flex-col gap-3 ${FADE}`}>
      <div className="flex min-w-0 items-center gap-3">
        <TeamLogo logo={team.logo} logoDark={team.logoDark} abbr={team.abbr} size={48} />
        <p className="min-w-0 flex-1 truncate font-display text-2xl leading-tight font-bold">{team.name}</p>
        {live && <LiveBadge />}
      </div>

      <div className="grid min-h-0 flex-1 content-center gap-1.5">
        {live ? (
          <>
            <LiveScore game={live} />
            <p className="truncate text-sm font-medium tabular-nums">{liveStatus(live)}</p>
          </>
        ) : next ? (
          <>
            <p className="text-sm text-muted">{next.note ? `Next game · ${next.note}` : "Next game"}</p>
            <Opponent game={next} teamId={team.id} size={28} className="text-xl font-bold" />
            <p className="truncate text-sm font-medium tabular-nums">{gameWhen(next, now)}</p>
            {venueAndTv(next) && <p className="truncate text-sm text-muted">{venueAndTv(next)}</p>}
          </>
        ) : last ? (
          <>
            <p className="text-sm text-muted">Last game · {gameDate(last, now)}</p>
            <p className="flex min-w-0 items-center gap-2 text-xl font-bold">
              {result && <OutcomeBadge outcome={result} />}
              <span className="shrink-0 tabular-nums">{scoreLine(last, team.id)}</span>
              <Opponent game={last} teamId={team.id} size={28} />
            </p>
            <p className="text-sm text-muted">No upcoming games scheduled.</p>
          </>
        ) : (
          <p className="text-sm text-muted">{loading ? "Loading…" : error ? "Couldn't load games. It tries again in a minute." : "No games scheduled."}</p>
        )}
      </div>
    </div>
  );
}
