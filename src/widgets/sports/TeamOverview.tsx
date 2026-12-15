"use client";

import { useState } from "react";
import { CityPhotoImage } from "@/components/CityPhotoImage";
import { CalendarIcon, StarIcon } from "@/components/icons";
import { PhotoCredit } from "@/components/PhotoCredit";
import { TeamLogo } from "@/components/sports/TeamLogo";
import { useVenuePhoto } from "@/lib/cityPhoto";
import { useTeamGames } from "@/lib/sports";
import {
  gameDate,
  gameDay,
  gameTime,
  gameWhen,
  leagueOf,
  liveStatus,
  outcome,
  scoreLine,
  sides,
  venueCountry,
  type FollowedTeam,
  type Game,
  type Venue,
} from "@/lib/sportsModel";
import { LiveBadge, LiveScore, Opponent, OutcomeBadge, TeamBackdrop, venueAndTv } from "./parts";

interface Props {
  team: FollowedTeam;
  now: Date;
  onFavorite: (on: boolean) => void;
  onUnfollow: () => void;
  /** Open the Add to calendar sub-view. */
  onCalendar: () => void;
}

/** Upcoming games listed before "Show all". */
const UPCOMING_SHOWN = 8;

/** One team: a banner of its arena (or city), the live or next game, upcoming games and the last 5 results. */
export function TeamOverview({ team, now, onFavorite, onUnfollow, onCalendar }: Props) {
  const { view, venue, error, loading } = useTeamGames(team, now);
  const { live, next, upcoming, recent } = view;
  const featured = live ?? next;
  const rest = upcoming.filter((g) => g !== featured);
  const [all, setAll] = useState(false);
  const sport = leagueOf(team.league).sport;

  return (
    <div className="grid gap-5 px-2 pb-4">
      <div className="flex flex-wrap items-center gap-2 px-1">
        <button type="button" className="btn inline-flex items-center gap-1.5 text-sm font-medium" aria-pressed={team.favorite} onClick={() => onFavorite(!team.favorite)}>
          <StarIcon width={18} height={18} fill={team.favorite ? "currentColor" : "none"} />
          {team.favorite ? "Favourite" : "Add to favourites"}
        </button>
        <button type="button" className="btn inline-flex items-center gap-1.5 text-sm font-medium" aria-haspopup="dialog" onClick={onCalendar}>
          <CalendarIcon width={18} height={18} /> Add to calendar
        </button>
        <button type="button" className="btn-ghost min-h-11 px-2 text-sm font-medium" onClick={onUnfollow}>
          Unfollow
        </button>
      </div>

      <Banner team={team} venue={venue} />

      {featured ? (
        <section aria-label={live ? "Live game" : "Next game"} className="relative isolate overflow-hidden rounded-xl ring-1 ring-line">
          {/* The opponent's logo behind the game, in this team's colours. */}
          <TeamBackdrop team={team} logo={sides(featured, team.id).them} placement="center" />
          <div className="on-team relative grid gap-2 p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="label">{live ? "Now playing" : featured.note ? `Next game · ${featured.note}` : "Next game"}</p>
              {live && <LiveBadge />}
            </div>
            {live ? (
              <>
                <LiveScore game={live} />
                <p className="text-sm font-medium tabular-nums">{liveStatus(live)}</p>
              </>
            ) : (
              <>
                <Opponent game={featured} teamId={team.id} size={32} className="text-2xl font-bold" />
                <p className="font-medium tabular-nums">{gameWhen(featured, now)}</p>
              </>
            )}
            {venueAndTv(featured) && <p className="text-sm text-muted">{venueAndTv(featured)}</p>}
          </div>
        </section>
      ) : (
        <p className="px-1 text-muted">{loading ? "Loading games…" : error ? "Couldn't load games. It tries again in a minute." : "No upcoming games scheduled."}</p>
      )}

      {rest.length > 0 && (
        <section aria-labelledby="upcoming" className="grid gap-1">
          <h3 id="upcoming" className="label px-1">
            Upcoming
          </h3>
          <ul className="grid divide-y divide-line">
            {(all ? rest : rest.slice(0, UPCOMING_SHOWN)).map((g) => (
              <UpcomingRow key={g.id} game={g} teamId={team.id} now={now} />
            ))}
          </ul>
          {rest.length > UPCOMING_SHOWN && (
            <button type="button" className="btn-ghost min-h-11 justify-self-start px-1 text-sm font-medium" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${rest.length}`}
            </button>
          )}
        </section>
      )}

      {recent.length > 0 && (
        <section aria-labelledby="results" className="grid gap-1">
          <h3 id="results" className="label px-1">
            Last {recent.length === 1 ? "game" : `${recent.length} games`}
          </h3>
          <ul className="grid divide-y divide-line">
            {recent.map((g) => {
              const o = outcome(g, team.id, sport);
              return (
                <li key={g.id} className="flex items-center gap-3 px-1 py-2.5">
                  <span className="w-14 shrink-0 text-sm text-muted tabular-nums">{gameDate(g, now)}</span>
                  <Opponent game={g} teamId={team.id} className="flex-1" />
                  <span className="shrink-0 font-semibold tabular-nums">
                    {scoreLine(g, team.id)}
                    {g.extra && <span className="ml-1 text-xs font-medium text-muted">{g.extra}</span>}
                  </span>
                  {o && <OutcomeBadge outcome={o} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function UpcomingRow({ game, teamId, now }: { game: Game; teamId: string; now: Date }) {
  const { home } = sides(game, teamId);
  const extra = venueAndTv(game);
  return (
    <li className="grid grid-cols-[6.25rem_minmax(0,1fr)] items-center gap-x-3 px-1 py-2.5">
      <span className="grid text-sm tabular-nums">
        <span className="font-medium">{gameDay(game, now)}</span>
        <span className="text-muted">{game.timeTbd ? "TBD" : gameTime(game)}</span>
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <Opponent game={game} teamId={teamId} className="font-medium" />
          <span className="shrink-0 text-xs text-muted">{home ? "Home" : "Away"}</span>
          {game.state === "postponed" && <span className="shrink-0 text-xs font-medium text-warn">Postponed</span>}
        </span>
        {extra && <span className="truncate text-sm text-muted">{extra}</span>}
      </span>
    </li>
  );
}

/** The arena (or city) photo with the logo and name over it; the team's colours until a photo loads. */
function Banner({ team, venue }: { team: FollowedTeam; venue?: Venue }) {
  const photo = useVenuePhoto(venue?.city ? { name: venue.name, city: venue.city, country: venueCountry(venue) } : null);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const shown = !!photo && loaded[photo.id] === true;
  return (
    <figure
      className={`relative isolate aspect-[16/9] overflow-hidden rounded-xl ring-1 ring-line ${shown ? "theme-dark text-ink" : "on-team"}`}
      data-theme={shown ? "dark" : undefined}
    >
      {!shown && <TeamBackdrop team={team} />}
      {photo && (
        <CityPhotoImage
          photo={photo}
          widths={[640, 960]}
          sizes="(min-width: 40rem) 420px, 100vw"
          onReady={(ok) => setLoaded((m) => ({ ...m, [photo.id]: ok }))}
          className="absolute inset-0 size-full"
        />
      )}
      {shown && (
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(6_17_16/0.25),transparent_35%,rgb(6_17_16/0.88))]" aria-hidden="true" />
      )}
      <figcaption className="absolute inset-x-0 bottom-0 flex items-end gap-3 p-3">
        <span className={`grid shrink-0 place-items-center rounded-xl p-1.5 ${shown ? "bg-white/90" : "bg-bg/70"}`}>
          {/* Over a photo, the light-background logo on a white tile reads on any image. */}
          <TeamLogo logo={team.logo} logoDark={shown ? undefined : team.logoDark} abbr={team.abbr} size={52} />
        </span>
        <span className="grid min-w-0 gap-0.5">
          <span className={`truncate font-display text-xl font-bold ${shown ? "text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]" : ""}`}>{team.name}</span>
          <span className={`truncate text-sm ${shown ? "text-white/85" : "text-muted"}`}>
            {[leagueOf(team.league).short, venue?.name].filter(Boolean).join(" · ")}
          </span>
          {shown && <PhotoCredit photo={photo} />}
        </span>
      </figcaption>
    </figure>
  );
}
