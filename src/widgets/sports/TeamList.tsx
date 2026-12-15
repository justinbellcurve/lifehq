"use client";

import { ChevronRightIcon, CloseIcon, PlusIcon } from "@/components/icons";
import { TeamLogo } from "@/components/sports/TeamLogo";
import type { Followed } from "@/lib/sports";
import { LEAGUES, teamKey, type LeagueId } from "@/lib/sportsModel";
import { FollowAll } from "./FollowAll";
import { StarButton } from "./StarButton";

interface Props {
  followed: Followed;
  onOpen: (key: string) => void;
  /** Open Add team (on a league's list when given). */
  onAdd: (league?: LeagueId) => void;
  onUnfollow: (key: string) => void;
}

/** View teams: followed teams by league, each with a favourite star and Unfollow (with Undo). */
export function TeamList({ followed, onOpen, onAdd, onUnfollow }: Props) {
  const groups = LEAGUES.map((l) => ({ league: l, teams: followed.teams.filter((t) => t.league === l.id).sort((a, b) => a.name.localeCompare(b.name)) })).filter(
    (g) => g.teams.length,
  );

  return (
    <div className="grid gap-5 px-2 pb-4">
      {groups.length === 0 && (
        <p className="px-1 pt-2 text-muted">You&apos;re not following any teams yet. Add one to see its games and scores.</p>
      )}
      {groups.length > 0 && !followed.teams.some((t) => t.favorite) && (
        <p className="px-1 text-sm text-muted">Star a team to show it on the dashboard card.</p>
      )}
      {groups.map(({ league, teams }) => (
        <section key={league.id} aria-labelledby={`league-${league.id}`} className="grid gap-1">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 id={`league-${league.id}`} className="flex items-center gap-2 font-display text-lg font-bold">
              <TeamLogo logo={league.logo} abbr={league.short} size={24} />
              {league.short}
            </h3>
            <FollowAll league={league.id} followed={followed} />
          </div>
          <ul className="grid gap-0.5">
            {teams.map((t) => (
              <li key={teamKey(t)} className="flex items-center gap-1">
                <button type="button" className="menu-row min-w-0 flex-1" onClick={() => onOpen(teamKey(t))}>
                  <TeamLogo logo={t.logo} logoDark={t.logoDark} abbr={t.abbr} size={32} />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                  <ChevronRightIcon className="shrink-0 text-muted" width={18} height={18} />
                </button>
                <StarButton on={t.favorite} name={t.name} onChange={(on) => followed.setFavorite(teamKey(t), on)} />
                <button type="button" className="icon-btn text-muted" aria-label={`Unfollow ${t.name}`} onClick={() => onUnfollow(teamKey(t))}>
                  <CloseIcon width={18} height={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {/* Always reachable, however long the list: pinned to the bottom of the panel. */}
      <div className="sticky bottom-0 -mx-2 bg-bg/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] backdrop-blur">
        <button type="button" className="btn btn-primary inline-flex items-center gap-1.5" onClick={() => onAdd()}>
          <PlusIcon width={18} height={18} /> Add team
        </button>
      </div>
    </div>
  );
}
