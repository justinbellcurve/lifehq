"use client";

import { useEffect, useState } from "react";
import { useLeagueTeams, type Followed } from "@/lib/sports";
import { leagueOf, teamKey, type LeagueId } from "@/lib/sportsModel";

/**
 * "Follow all teams in <league>": loads the league's teams when pressed (not before), then follows
 * every one not followed yet. Shows "Following all" once they all are.
 */
export function FollowAll({
  league,
  followed,
  long = false,
  eager = false,
  className = "",
}: {
  league: LeagueId;
  followed: Followed;
  long?: boolean;
  /** The league's list is already shown: read it now (so "Following all" shows before any press). */
  eager?: boolean;
  className?: string;
}) {
  const [want, setWant] = useState(false);
  const { teams, error, loading, retry } = useLeagueTeams(want || eager ? league : null);
  const { followAll } = followed;
  const have = new Set(followed.teams.map(teamKey));
  const all = !!teams?.length && teams.every((t) => have.has(teamKey(t)));

  useEffect(() => {
    if (want && teams?.length) followAll(teams);
  }, [want, teams, followAll]);

  const short = leagueOf(league).short;
  const label = all ? "Following all" : want && loading ? "Following…" : error ? "Couldn't load teams. Try again" : long ? `Follow all teams in ${short}` : "Follow all";
  return (
    <button
      type="button"
      className={`btn text-sm font-medium ${className}`}
      disabled={all || (want && loading)}
      aria-label={long || all ? undefined : `Follow all ${short} teams`}
      onClick={() => {
        if (error) retry();
        setWant(true);
      }}
    >
      {label}
    </button>
  );
}
