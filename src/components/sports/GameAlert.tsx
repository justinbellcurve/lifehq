"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloseIcon, TrophyIcon } from "@/components/icons";
import { SlidePanel } from "@/components/SlidePanel";
import { useFollowedTeams, useStartRecheck, useTeamGames } from "@/lib/sports";
import {
  announcement,
  dismissGames,
  dueGameAlerts,
  matchup,
  readDismissed,
  readSportsNotify,
  SPORTS_DISMISS_KEY,
  SPORTS_NOTIFY_KEY,
  startOf,
  startsIn,
  type DismissedAlerts,
  type SportsNotify,
} from "@/lib/sportsAlerts";
import { notify, registerNoticeOpener } from "@/lib/notify";
import { gameTime, teamKey, type FollowedTeam, type Game } from "@/lib/sportsModel";
import { updateStored, useStored } from "@/lib/store";
import { useNow } from "@/lib/useNow";
import { AddToCalendar } from "@/widgets/sports/AddToCalendar";
import { TeamOverview } from "@/widgets/sports/TeamOverview";

/** One favourite's games, from the widget's shared cache, with its starts checked again shortly before. */
function Probe({ team, now, report }: { team: FollowedTeam; now: Date | null; report: (key: string, games: Game[]) => void }) {
  const { games } = useTeamGames(team, now);
  useStartRecheck(team, games, now);
  const key = teamKey(team);
  useEffect(() => report(key, games), [key, games, report]);
  return null;
}

/**
 * "Starts in 10 min" for favourite teams' games, at the top of the dashboard: from 10 minutes before
 * until 5 after the start (`dueGameAlerts`), two at once in one banner. Each game opens its team's
 * overview; X closes it on every device (synced `alerts:sports`). Screen readers hear each new alert
 * once (a separate live region; focus never moves). The setting is My teams' (synced
 * `notifications.sports`, on by default).
 */
export function GameAlert() {
  const now = useNow();
  const { teams, setFavorite, unfollow } = useFollowedTeams();
  const favorites = useMemo(() => teams.filter((t) => t.favorite), [teams]);
  const [rawSetting] = useStored<SportsNotify>(SPORTS_NOTIFY_KEY);
  const [rawDismissed] = useStored<DismissedAlerts>(SPORTS_DISMISS_KEY);
  const setting = readSportsNotify(rawSetting);
  const [games, setGames] = useState<Record<string, Game[]>>({});
  const report = useCallback((key: string, list: Game[]) => setGames((g) => (g[key] === list ? g : { ...g, [key]: list })), []);

  const alerts = now
    ? dueGameAlerts(
        favorites.map((team) => ({ team, games: games[teamKey(team)] ?? [] })),
        now.getTime(),
        readDismissed(rawDismissed),
        setting,
      )
    : [];

  // Screen readers: this text changes only when the set of due games (or a start time) changes, not
  // with the ticking "Starts in", so each alert is announced once.
  const spoken = now ? announcement(alerts, gameTime) : "";

  const [open, setOpen] = useState<string | null>(null);
  const [calendar, setCalendar] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const panelTeam = teams.find((t) => teamKey(t) === open) ?? null;

  // The notification centre opens a game's team overview here (works with My teams hidden).
  useEffect(
    () =>
      registerNoticeOpener("sports", (target, from) => {
        openerRef.current = from;
        setCalendar(false);
        setOpen(target ?? null);
      }),
    [],
  );

  // Each due alert is also a notification, once per game (its id) on every device. Stable text only:
  // the start's clock time, never "in 9 min".
  const dueIds = alerts.map((a) => a.game.id).join();
  useEffect(() => {
    for (const { game, teams: mine } of alerts)
      notify({
        id: `sports:${game.id}`,
        widget: "sports",
        title: matchup(game),
        text: `Starts at ${gameTime(game)}${game.tv.length ? ` · ${game.tv.join(", ")}` : ""}`,
        time: startOf(game),
        link: { widget: "sports", target: teamKey(mine[0]) },
      });
    // Only when the set of due games changes, not every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dueIds]);

  const close = () =>
    updateStored<DismissedAlerts>(SPORTS_DISMISS_KEY, (d) =>
      dismissGames(
        readDismissed(d),
        alerts.map((a) => a.game.id),
        Date.now(),
      ),
    );

  return (
    <>
      {setting.gameStart.on && favorites.map((t) => <Probe key={teamKey(t)} team={t} now={now} report={report} />)}
      <p aria-live="polite" className="sr-only">
        {spoken}
      </p>
      {now && alerts.length > 0 && (
        <section aria-label={alerts.length === 1 ? "Game starting soon" : "Games starting soon"} className="game-alert card flex items-start gap-3 py-2.5 pr-2 pl-4 lg:col-span-12" data-game-alert>
          <TrophyIcon className="mt-2.5 shrink-0 text-accent" aria-hidden="true" />
          <ul className="grid min-w-0 flex-1">
            {alerts.map(({ game, teams: mine }) => (
              <li key={game.id}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="-mx-2 grid min-h-11 w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1.5 text-left hover:bg-sunk focus-visible:outline-2 focus-visible:outline-accent"
                  onClick={(e) => {
                    openerRef.current = e.currentTarget;
                    setCalendar(false);
                    setOpen(teamKey(mine[0]));
                  }}
                >
                  <span className="font-semibold">{matchup(game)}</span>
                  <span className="text-sm text-muted">
                    {startsIn(game, now.getTime())} · {gameTime(game)}
                    {game.tv.length > 0 && ` · ${game.tv.join(", ")}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="icon-btn shrink-0" aria-label={alerts.length === 1 ? "Close game alert" : "Close game alerts"} onClick={close}>
            <CloseIcon width={18} height={18} />
          </button>
        </section>
      )}
      {now && (
        <SlidePanel
          open={!!panelTeam}
          onClose={() => setOpen(null)}
          title={panelTeam?.name ?? "My teams"}
          mainKey={panelTeam ? `team:${teamKey(panelTeam)}` : "none"}
          closeLabel="Close team"
          returnFocusRef={openerRef}
          size="md"
          sub={calendar && panelTeam ? { key: `calendar:${teamKey(panelTeam)}`, title: "Add to calendar", content: <AddToCalendar team={panelTeam} now={now} /> } : null}
          onBack={() => setCalendar(false)}
        >
          {panelTeam && (
            <TeamOverview
              team={panelTeam}
              now={now}
              onFavorite={(f) => setFavorite(teamKey(panelTeam), f)}
              onUnfollow={() => {
                unfollow(teamKey(panelTeam));
                setOpen(null);
              }}
              onCalendar={() => setCalendar(true)}
            />
          )}
        </SlidePanel>
      )}
    </>
  );
}
