import { buildCalendar } from "@/lib/ics";
import { providerById } from "@/lib/server/sports";
import { validId } from "@/lib/server/sports/route";
import { isLeagueId } from "@/lib/sportsModel";

/**
 * GET /api/sports/calendar/nhl/espn/21.ics → a team's games as a subscribable iCalendar feed.
 *
 * Public on purpose: calendar apps (Google, Outlook, Apple) fetch it without LifeHQ's sign-in. So it
 * serves public schedule data only (no user data, nothing about followed teams), and only for a
 * real team: the league, source and ID must match the source's (cached) team list before any
 * schedule is fetched. Schedules come from the same server cache as the widget (~3 h).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ league: string; provider: string; team: string }> }) {
  const { league, provider: providerId, team: file } = await params;
  const teamId = file.replace(/\.ics$/i, "");
  const notFound = () => new Response("No such team calendar.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (!isLeagueId(league) || !validId(teamId)) return notFound();
  const provider = providerById(league, providerId);
  if (!provider) return notFound();

  try {
    const team = (await provider.teams(league)).find((t) => t.id === teamId);
    if (!team) return notFound();
    const { games } = await provider.schedule(league, teamId);
    const body = buildCalendar({ team, games, now: Date.now(), kind: "feed" });
    return new Response(body, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `inline; filename="${league}-${teamId}.ics"`,
        // Public schedule data: shared caches may keep it briefly.
        "Cache-Control": "public, max-age=900, s-maxage=1800",
      },
    });
  } catch (e) {
    console.error("Sports calendar failed:", e instanceof Error ? e.message : "unknown error");
    return new Response("Couldn't reach the sports data source. Try again later.", {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "600" },
    });
  }
}
