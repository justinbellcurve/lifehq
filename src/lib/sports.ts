"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { createRemote } from "./remote";
import { readStored, updateStored, useStored } from "./store";
import { needsRecheck } from "./sportsAlerts";
import { maybeLive, teamKey, teamView, type FollowedTeam, type Game, type LeagueId, type Team, type Venue } from "./sportsModel";

/*
 * Client side of the sports widget: followed teams in the synced "sportsTeams" key, and shared
 * caches of the /api/sports routes (team lists, schedules, live scores). Live scores are polled
 * every minute only while a followed team has a game in progress.
 */

// ---------- followed teams ----------

const KEY = "sportsTeams";

const asList = (v: unknown): FollowedTeam[] => (Array.isArray(v) ? (v as FollowedTeam[]).filter((t) => t && t.league && t.id) : []);

/** Only what the widget keeps for a team (no stray fields from the API). */
const toFollowed = (t: Team, favorite: boolean): FollowedTeam => ({
  league: t.league,
  provider: t.provider,
  id: t.id,
  name: t.name,
  short: t.short,
  abbr: t.abbr,
  ...(t.location && { location: t.location }),
  ...(t.logo && { logo: t.logo }),
  ...(t.logoDark && { logoDark: t.logoDark }),
  colors: t.colors,
  ...(t.venue && { venue: t.venue }),
  favorite,
});

export function useFollowedTeams() {
  const [stored] = useStored<FollowedTeam[]>(KEY);
  const teams = useMemo(() => asList(stored), [stored]);

  const follow = useCallback((t: Team, favorite = false) => {
    updateStored<FollowedTeam[]>(KEY, (v) => {
      const list = asList(v);
      return list.some((x) => teamKey(x) === teamKey(t)) ? list : [...list, toFollowed(t, favorite)];
    });
  }, []);

  /** Follows every team given that isn't followed yet (favourites untouched). */
  const followAll = useCallback((ts: Team[]) => {
    updateStored<FollowedTeam[]>(KEY, (v) => {
      const list = asList(v);
      const have = new Set(list.map(teamKey));
      return [...list, ...ts.filter((t) => !have.has(teamKey(t))).map((t) => toFollowed(t, false))];
    });
  }, []);

  const unfollow = useCallback((key: string) => {
    const list = asList(readStored(KEY));
    const index = list.findIndex((t) => teamKey(t) === key);
    if (index < 0) return null;
    updateStored<FollowedTeam[]>(KEY, (v) => asList(v).filter((t) => teamKey(t) !== key));
    return { team: list[index], index };
  }, []);

  const restore = useCallback((team: FollowedTeam, index: number) => {
    updateStored<FollowedTeam[]>(KEY, (v) => {
      const list = asList(v).filter((t) => teamKey(t) !== teamKey(team));
      list.splice(Math.min(index, list.length), 0, team);
      return list;
    });
  }, []);

  const setFavorite = useCallback((key: string, favorite: boolean) => {
    updateStored<FollowedTeam[]>(KEY, (v) => asList(v).map((t) => (teamKey(t) === key ? { ...t, favorite } : t)));
  }, []);

  /** Refresh stored details (logo, colours, venue) from a newer team list, without touching favourites. */
  const refresh = useCallback((ts: Team[]) => {
    const fresh = new Map(ts.map((t) => [teamKey(t), t]));
    const list = asList(readStored(KEY));
    const changed = list.some((t) => {
      const f = fresh.get(teamKey(t));
      return f && JSON.stringify(toFollowed(f, t.favorite)) !== JSON.stringify(t);
    });
    if (!changed) return;
    updateStored<FollowedTeam[]>(KEY, (v) =>
      asList(v).map((t) => {
        const f = fresh.get(teamKey(t));
        return f ? toFollowed(f, t.favorite) : t;
      }),
    );
  }, []);

  return { teams, follow, followAll, unfollow, restore, setFavorite, refresh };
}

export type Followed = ReturnType<typeof useFollowedTeams>;

// ---------- API caches ----------

const teamsRemote = createRemote<{ teams: Team[] }>({ freshMs: 12 * 3600_000 });
const scheduleRemote = createRemote<{ games: Game[]; venue?: Venue }>({ freshMs: 30 * 60_000 });
const liveRemote = createRemote<{ games: Game[] }>({ freshMs: 55_000, retryMs: 55_000, fast: true });

const q = (params: Record<string, string | undefined>) =>
  new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();

/** Every team in a league (for the Add team list). */
export function useLeagueTeams(league: LeagueId | null) {
  const url = league ? `/api/sports/teams?${q({ league })}` : null;
  const { data, error, loading } = teamsRemote.use(url);
  const retry = useCallback(() => url && teamsRemote.invalidate(url), [url]);
  return { teams: data?.teams ?? null, error, loading, retry };
}

const scheduleUrl = (t: Pick<FollowedTeam, "league" | "id" | "provider">) => `/api/sports/schedule?${q({ league: t.league, team: t.id, provider: t.provider })}`;

// Live game states seen this session, by game ID: they outrank the (hours-old) cached schedule.
const liveGames = new Map<string, Game>();
const liveListeners = new Set<() => void>();
let liveVersion = 0;
const subscribeLive = (l: () => void) => {
  liveListeners.add(l);
  return () => liveListeners.delete(l);
};
function recordLive(games: Game[]) {
  let changed = false;
  for (const g of games) {
    const prev = liveGames.get(g.id);
    if (!prev || JSON.stringify(prev) !== JSON.stringify(g)) {
      liveGames.set(g.id, g);
      changed = true;
    }
  }
  if (changed) {
    liveVersion++;
    liveListeners.forEach((l) => l());
  }
}

/**
 * A team's games (with live scores merged in), its home venue, and the view the card and overview
 * use: live, next, last, upcoming and recent. While a game is (or should be) in progress, its live
 * state is fetched every minute.
 */
export function useTeamGames(team: FollowedTeam | null, now: Date | null) {
  const { data, error, loading } = scheduleRemote.use(team ? scheduleUrl(team) : null);
  const version = useSyncExternalStore(
    subscribeLive,
    () => liveVersion,
    () => 0,
  );
  const games = useMemo(
    () => (data?.games ?? []).map((g) => liveGames.get(g.id) ?? g),
    // liveVersion: re-merge when live states change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, version],
  );
  const t = now?.getTime() ?? 0;
  const watching = team && now ? games.filter((g) => maybeLive(g, t)).map((g) => g.id) : [];
  const liveUrl = team && watching.length ? `/api/sports/live?${q({ league: team.league, provider: team.provider, ids: watching.join(",") })}` : null;
  const live = liveRemote.use(liveUrl);
  useEffect(() => {
    if (live.data?.games?.length) recordLive(live.data.games);
  }, [live.data]);

  const view = useMemo(() => teamView(games, t), [games, t]);
  return { games, view, venue: data?.venue ?? team?.venue, error, loading: loading && !data };
}

/**
 * Checks again, from 20 minutes before, the start of a team's games about to begin: schedules are
 * cached for hours, and a start can move or a game be postponed. The league scoreboard (/live) is
 * merged like live scores, so `useTeamGames` shows the fresher state.
 */
export function useStartRecheck(team: FollowedTeam | null, games: readonly Game[], now: Date | null) {
  const t = now?.getTime() ?? 0;
  const ids = team && now ? games.filter((g) => needsRecheck(g, t)).map((g) => g.id) : [];
  const url = team && ids.length ? `/api/sports/live?${q({ league: team.league, provider: team.provider, ids: ids.join(",") })}` : null;
  const { data } = liveRemote.use(url, { freshMs: 4 * 60_000 });
  useEffect(() => {
    if (data?.games?.length) recordLive(data.games);
  }, [data]);
}
