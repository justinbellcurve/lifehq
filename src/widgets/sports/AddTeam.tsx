"use client";

import { useEffect, useId, useState } from "react";
import { CheckIcon, ChevronRightIcon, SearchIcon } from "@/components/icons";
import { TeamLogo } from "@/components/sports/TeamLogo";
import { useLeagueTeams, type Followed } from "@/lib/sports";
import { LEAGUES, leagueOf, teamKey, type LeagueId } from "@/lib/sportsModel";
import { FollowAll } from "./FollowAll";
import { StarButton } from "./StarButton";

interface Props {
  league: LeagueId | null;
  onLeague: (league: LeagueId) => void;
  followed: Followed;
}

/** Add team: step 1 picks a league, step 2 lists its teams (searchable) to follow and star. */
export function AddTeam({ league, onLeague, followed }: Props) {
  return league ? <LeagueTeams league={league} followed={followed} /> : <LeaguePicker onLeague={onLeague} followed={followed} />;
}

function LeaguePicker({ onLeague, followed }: { onLeague: (l: LeagueId) => void; followed: Followed }) {
  return (
    <ul className="grid gap-0.5 px-2 pb-4" aria-label="Leagues">
      {LEAGUES.map((l) => {
        const n = followed.teams.filter((t) => t.league === l.id).length;
        return (
          <li key={l.id}>
            <button type="button" className="menu-row" onClick={() => onLeague(l.id)}>
              <TeamLogo logo={l.logo} abbr={l.short} size={36} />
              <span className="grid min-w-0 flex-1">
                <span className="font-medium">{l.short}</span>
                <span className="truncate text-sm text-muted">{l.name}</span>
              </span>
              {n > 0 && <span className="shrink-0 text-sm text-muted">{n} followed</span>}
              <ChevronRightIcon className="shrink-0 text-muted" width={18} height={18} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function LeagueTeams({ league, followed }: { league: LeagueId; followed: Followed }) {
  const { teams, error, loading, retry } = useLeagueTeams(league);
  const [query, setQuery] = useState("");
  const searchId = useId();
  const { refresh } = followed;
  // Keep followed teams' logos, colours and venues current.
  useEffect(() => {
    if (teams?.length) refresh(teams);
  }, [teams, refresh]);

  const byKey = new Map(followed.teams.map((t) => [teamKey(t), t]));
  const q = fold(query.trim());
  const shown = (teams ?? []).filter((t) => !q || fold(`${t.name} ${t.abbr} ${t.location ?? ""}`).includes(q));
  const short = leagueOf(league).short;

  return (
    <div className="grid gap-3 px-2 pb-4">
      <div className="grid gap-2 px-1">
        <label htmlFor={searchId} className="sr-only">
          Search {short} teams
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" width={18} height={18} />
          <input
            id={searchId}
            type="search"
            className="field pl-9"
            placeholder={`Search ${short} teams`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
        {teams && teams.length > 0 && <FollowAll league={league} followed={followed} long eager className="justify-self-start" />}
      </div>

      {loading && !teams && <p className="px-1 text-muted">Loading teams…</p>}
      {error && !teams && (
        <p className="flex flex-wrap items-center gap-2 px-1 text-muted">
          Couldn&apos;t load {short} teams.
          <button type="button" className="btn text-sm" onClick={retry}>
            Try again
          </button>
        </p>
      )}
      {teams && shown.length === 0 && <p className="px-1 text-muted">No {short} team matches “{query.trim()}”.</p>}

      <ul className="grid gap-0.5" aria-label={`${short} teams`}>
        {shown.map((t) => {
          const mine = byKey.get(teamKey(t));
          return (
            <li key={teamKey(t)} className="flex items-center gap-1">
              <button
                type="button"
                className="menu-row min-w-0 flex-1"
                aria-pressed={!!mine}
                onClick={() => (mine ? followed.unfollow(teamKey(t)) : followed.follow(t))}
              >
                <TeamLogo logo={t.logo} logoDark={t.logoDark} abbr={t.abbr} size={32} />
                <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                <span className={`inline-flex shrink-0 items-center gap-1 text-sm ${mine ? "font-medium text-accent" : "text-muted"}`}>
                  {mine ? (
                    <>
                      <CheckIcon width={16} height={16} /> Following
                    </>
                  ) : (
                    "Follow"
                  )}
                </span>
              </button>
              <StarButton
                on={!!mine?.favorite}
                name={t.name}
                onChange={(on) => (mine ? followed.setFavorite(teamKey(t), on) : on && followed.follow(t, true))}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
