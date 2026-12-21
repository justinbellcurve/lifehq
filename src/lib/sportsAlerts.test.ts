// Game start alerts. Made-up teams and games. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  announcement,
  dismissGames,
  dueGameAlerts,
  isDue,
  matchup,
  needsRecheck,
  readDismissed,
  readSportsNotify,
  startsIn,
  type SportsNotify,
} from "./sportsAlerts.ts";
import type { FollowedTeam, Game } from "./sportsModel.ts";

const START = Date.parse("2026-12-18T00:00:00Z"); // 7:00 p.m. Toronto
const MIN = 60_000;
const team = (id: string, name: string, favorite = true): FollowedTeam => ({
  league: "nhl", provider: "espn", id, name, short: name, abbr: name.slice(0, 3).toUpperCase(), colors: ["#000000", "#ffffff"], favorite,
});
const NORTH = team("1", "Northern Owls"), RIVER = team("2", "River Foxes"), HARBOUR = team("3", "Harbour Seals");
const side = (t: FollowedTeam) => ({ id: t.id, name: t.name, short: t.short, abbr: t.abbr });
const game = (id: string, home: FollowedTeam, away: FollowedTeam, start = START, extra: Partial<Game> = {}): Game => ({
  id, league: "nhl", start: new Date(start).toISOString(), state: "pre", home: side(home), away: side(away), tv: ["Example TV"], ...extra,
});
const ON: SportsNotify = readSportsNotify(null);
const NONE = readDismissed(null);
const due = (entries: { team: FollowedTeam; games: Game[] }[], now: number, d = NONE, s = ON) => dueGameAlerts(entries, now, d, s).map((a) => a.game.id);

describe("game start alerts", () => {
  it("defaults: on, 10 minutes; bad values fall back", () => {
    assert.deepEqual(readSportsNotify(undefined), { v: 1, gameStart: { on: true, minutes: 10, push: true } });
    assert.deepEqual(readSportsNotify({ gameStart: { on: false, minutes: -3 } }), { v: 1, gameStart: { on: false, minutes: 10, push: true } });
    assert.equal(readSportsNotify({ gameStart: { on: true, push: false } }).gameStart.push, false);
  });

  it("timing: from 10 min before until 5 min after the start", () => {
    const g = game("g1", NORTH, RIVER);
    assert.equal(isDue(g, START - 10 * MIN - 1, 10), false);
    assert.equal(isDue(g, START - 10 * MIN, 10), true);
    assert.equal(isDue(g, START, 10), true);
    assert.equal(isDue(g, START + 5 * MIN - 1, 10), true);
    assert.equal(isDue(g, START + 5 * MIN, 10), false);
  });

  it("a device opening the dashboard 3 min after the start shows it; 6 min after doesn't", () => {
    const live = game("g1", NORTH, RIVER, START, { state: "live" });
    assert.deepEqual(due([{ team: NORTH, games: [live] }], START + 3 * MIN), ["g1"]);
    assert.deepEqual(due([{ team: NORTH, games: [live] }], START + 6 * MIN), []);
  });

  it("never for a postponed, canceled or finished game, or one without a time", () => {
    for (const extra of [{ state: "postponed" }, { state: "canceled" }, { state: "post" }, { timeTbd: true }] as Partial<Game>[]) {
      assert.deepEqual(due([{ team: NORTH, games: [game("g1", NORTH, RIVER, START, extra)] }], START - 5 * MIN), [], JSON.stringify(extra));
    }
  });

  it("favourites only, and only with the setting on", () => {
    const g = game("g1", NORTH, RIVER);
    assert.deepEqual(due([{ team: { ...NORTH, favorite: false }, games: [g] }], START - 5 * MIN), []);
    assert.deepEqual(due([{ team: NORTH, games: [g] }], START - 5 * MIN, NONE, { v: 1, gameStart: { on: false, minutes: 10, push: true } }), []);
  });

  it("two games at once share one alert, soonest first; one game of two favourites shows once", () => {
    const a = game("a", NORTH, HARBOUR, START + 2 * MIN), b = game("b", RIVER, team("9", "Lake Herons", false), START);
    const both = dueGameAlerts([{ team: NORTH, games: [a] }, { team: RIVER, games: [b] }], START - 5 * MIN, NONE, ON);
    assert.deepEqual(both.map((x) => x.game.id), ["b", "a"]);
    const shared = game("s", NORTH, RIVER);
    const once = dueGameAlerts([{ team: NORTH, games: [shared] }, { team: RIVER, games: [shared] }], START - 5 * MIN, NONE, ON);
    assert.equal(once.length, 1);
    assert.deepEqual(once[0].teams.map((t) => t.name), ["Northern Owls", "River Foxes"]);
  });

  it("a closed alert stays closed; old closings are dropped after two days", () => {
    const g = game("g1", NORTH, RIVER);
    const closed = dismissGames(NONE, ["g1"], START - 8 * MIN);
    assert.deepEqual(due([{ team: NORTH, games: [g] }], START - 5 * MIN, closed), []);
    const later = dismissGames(closed, ["g2"], START + 3 * 86_400_000);
    assert.deepEqual(Object.keys(later.dismissed), ["g2"]);
    assert.deepEqual(readDismissed({ dismissed: { x: 5, y: "no" } }).dismissed, { x: 5 });
  });

  it("a start that moved (seen by the recheck) moves the window", () => {
    const moved = game("g1", NORTH, RIVER, START + 30 * MIN);
    assert.deepEqual(due([{ team: NORTH, games: [moved] }], START - 5 * MIN), []);
    assert.deepEqual(due([{ team: NORTH, games: [moved] }], START + 25 * MIN), ["g1"]);
    assert.equal(needsRecheck(game("g1", NORTH, RIVER), START - 20 * MIN), true);
    assert.equal(needsRecheck(game("g1", NORTH, RIVER), START - 21 * MIN), false);
    assert.equal(needsRecheck(game("g1", NORTH, RIVER), START), false, "started: the live poll takes over");
  });

  it("text", () => {
    const g = game("g1", NORTH, RIVER);
    assert.equal(matchup(g), "River Foxes at Northern Owls");
    assert.equal(startsIn(g, START - 10 * MIN), "Starts in 10 min");
    assert.equal(startsIn(g, START), "Starting now");
    assert.equal(startsIn(g, START + 3 * MIN), "Started 3 min ago");
    const alerts = dueGameAlerts([{ team: NORTH, games: [g] }], START - 5 * MIN, NONE, ON);
    assert.equal(announcement(alerts, () => "7:00 p.m."), "Game starting soon: River Foxes at Northern Owls, 7:00 p.m., on Example TV.");
  });
});
