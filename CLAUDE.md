# LifeHQ: project guide for Claude Code

@AGENTS.md

## What this is
LifeHQ is Justin's personal home base: a widget-based dashboard he leaves open all day on his Mac
(installed from Chrome as its own window) and checks on his phone. Built gradually, one module at a time.
Planning, roadmap and decisions happen in his LifeHQ chat in the Claude app; this repo is where they get built.

## Stack (decided Nov 2026)
- Next.js 16 (App Router, `cacheComponents` on) + React 19 + TypeScript, Tailwind CSS 4
- Installable PWA: `src/app/manifest.ts`, icons in `public/`
- Next: Supabase (sign-in for Justin only, Postgres, realtime sync), deploy on Vercel
- Later: scheduled server jobs + web push for notifications; Expo/React Native only if widgets
  or Live Activities become worth it. Keep logic out of UI components so that port stays easy.
- Machine: Intel Mac, Node via the official installer (no Homebrew). IDE: IntelliJ IDEA.

## How the code is organized
- `src/widgets/` holds one client component per module. `registry.ts` is the home screen's default: order, title,
  one-line `description` and `Icon` (the widget lists), `width: { min, def }` (desktop columns of 12: 3, 6, 9 or 12 = 25–100%),
  optional `Settings` (the widget's own settings, e.g. Trip's home airports), optional `Notifications` (its
  notification options, shown as one "Notifications" section of its settings) and `fixed` (the greeting: always
  first, never moved or removed, as it holds the menu).
- Every widget has its own original illustrated scene, drawn in code in the LifeHQ colours (forest, teal, sun),
  with light and dark versions (like `WeatherScene`, `CheckInScene`, the transit scenes, `NewsScene`, `FitnessScene`): it fills the
  empty state and is the card's header band (title and pencil on it, text AA). Never a plain card; a new widget
  includes its scene from the start. No logos, wordmarks or real brands in the art; motion stops with reduced motion.
- Keep cards compact (desktop and 375px): nothing repeated on every row (e.g. GO's board drops a destination that
  matches its column, "To Union Station"; screen readers still hear it), rows that can share a line do (TTC lines
  without alerts), buttons sit on a row that's already there (News More, check-in's Change priorities), and a
  scene's spacer leaves only the room its art needs (Transit: GO 40px, MiWay 56px, TTC 80px, VIA 96px: its sun
  sits higher). Never below 44px tap targets or smaller text; compact, never drop information.
- Lists that fill spare height (`src/lib/useFillCount.ts`, pure rules in `src/lib/fill.ts`, tested in `fill.test.ts`):
  Birthdays (4 → 8), News (4 → 8 headlines), Transit's VIA trip and station lists and a GO favourite trip (3 → 6;
  GO's station board and TTC/MiWay stay as they are: stacked groups would push each other down). The list area is
  `flex: 1 1 0px` with a min-height of its first `min` items (`overflow: clip`), a flex child of the widget's growing
  column, so the widget's natural height (what sizes the row) is always its minimum and extras can never make a row
  taller or feed a neighbour's fill. The hook tries one more item at a time and keeps it only if it fits whole
  (`fillStep`; a ceiling stops it bouncing), re-measuring (debounced) on resize, width, font loads and data
  changes. Items are the area's `[data-fill-item]`s in order. Desktop grid (lg) only; phones and collapsed tiles
  show the minimum. Use `const { attach, style, count } = useFillCount(...)` destructured (`ref={attach}`): the
  React Compiler treats an object holding a ref as one. Birthdays' extras are always more of Coming up
  (`cardPicks(s, count)`: today's stays at most 4 with "+N more today", then 1 recent).
- Adding a module = new component in `src/widgets/` + one entry in `registry.ts`. Nothing else: it shows up at the
  end of everyone's dashboard, and in Menu > Widget settings with Hide on mobile and Remove widget for free. A widget's root should grow (`flex-1`): cards in a row share its height.
- Widths (desktop only; below lg every widget is full width): check-in min 50% (default 75%), weather 25% (25%),
  trip 50% (50%), My teams, Transit, News and Fitness 25% (50%). Each card is a `@container` (the Tile's section) and lays
  itself out by its own width, never the viewport's: use container variants (`@sm:`, `@max-xs:`), not `sm:`/`lg:`,
  inside a widget. Under 20rem (a 25% card) it's phone-like and stacks rather than cuts: GO's destination goes under
  its time, weather's icon above the city, headers wrap the badge/label and buttons under the title, and `.truncate`
  text wraps (`globals.css`); inside a card a grid's one column is `minmax(0, 1fr)` (`.tile-body`), so a long name
  never widens it. Test a widget at every width it allows, at 1024 (25% is ~230px) and 1440.
  `src/lib/widths.ts` (pure, tested): `chosenWidths` (saved, never under min, else default), `pack` (rows in order;
  a widget that doesn't fit starts the next row; a short row grows its widgets from the right, 25% at a time, so every
  row is 100% with no gap), `narrower` (the freed 25% to the right neighbour, else the left; alone in its row, the
  next widget moves up only if it fits at its width, else null = disabled) and `wider` (from the right neighbour, else
  the left, if above its min; else the row's last widget moves down). Chosen widths are kept wherever they fit (a
  cascade, a drag, a removal only changes how rows fill). Pencil row: "Make narrower" / "Make wider" (`WidgetSettingsButton`,
  44px, lg only, shown on card hover or focus-within, always on touch-only screens, disabled at the limits, gone in
  edit mode), each step saved with an Undo toast. Changes animate (FLIP, `useCardFlip` + pure `src/lib/flip.ts`):
  a width step, its Undo, and moves/removals in edit mode call `capture()` first; every card whose box changed slides
  and scales from its old box over 250 ms (ease-out, baked into keyframes), its content laid out at the final size at
  once (inverse scale, clipped to the frame, faded in over the last 150 ms when the width changed), so text never
  re-wraps frame by frame. Never on load, a synced change, below lg or with Reduce Motion; the arrows wait
  (`aria-disabled`, focus stays) until the cards settle.
- `src/components/Dashboard.tsx` renders the desktop "wall" grid and phone "glance" layout, plus edit mode (hold a
  widget ~500 ms or "Edit dashboard"; Done/Esc): drag to reorder (dnd-kit core + sortable, order shown live and saved
  on drop; arrow keys move a focused widget), minus to remove with Undo, "Add widget" panel. Removing only hides a
  widget, never its data. `src/lib/dashboard.ts` (pure): `resolveLayout` (saved order/hidden/phoneHidden vs the
  registry: unknown ids dropped, new ones appended, a missing `phoneHidden` = none), `moveAmong` (a phone reorder keeps widgets hidden on mobile in place),
  `hideWidget`/`showWidget` (both clear that widget's Hide on mobile), `setPhoneHidden`. The layout is the synced
  `dashboard` key `{ order, hidden, phoneHidden, widths? }` (widths: id → columns; old layouts have none = defaults);
  every write goes through `useDashboardLayout().save` with all of them (Undo restores a `snapshot()`; Reset clears
  them, widths too). It waits for the first pull instead of flashing the
  default. Below lg the Dashboard leaves out `phoneHidden` widgets; if that's all of them it says so and links to
  Widget settings (`openMenuAt("widgets")`).
- Collapse (phones, below md = 768 px; pure rules in `src/lib/collapse.ts`, tested): every widget but the greeting has
  a chevron right of its pencil (`CollapseButton` in `WidgetSettingsButton`, 44px, labelled by the widget's name,
  `aria-expanded`/`aria-controls`). Collapsed, the Tile shows a slim header (name, a one-line summary, the chevron);
  one wrapper (`.tile-clip`: the card's radius token less its 1px border, overflow hidden) clips the scene bands, the
  slim header and the body together, so corners match in every state and mid-animation (never give the layers their
  own radii); the body is `inert` and its height animates (grid rows 1fr ↔ 0fr, 200 ms, not on load, none with Reduce Motion);
  focus moves to the chevron now shown. The widget stays mounted (panels and state survive) and reports its line with
  `useTileSummary(text)` from data it already has (Weather "Toronto · 3° Cloudy", Check-in "Day closed" / "2 of 3
  done", Transit the tab's next departure as a clock time, My teams the shown team's next game or live score, News
  the newest headline, Fitness "2 of 3 this week", Trip the countdown; undefined = a part reports it); trip and
  My teams hold their slideshow still while collapsed (`useTileCollapsed`). Choices are per device
  (`lifehq-collapsed`, `useCollapseChoices`, never synced): `{ [id]: { collapsed, day } }`; Menu > Widget settings has
  "Expand all" / "Collapse all" at the top on phones only (`CollapseAll`: `setAll` for every widget the phone shows,
  as chevron choices made today, so they override the check-in's rule for today; toast with Undo restoring the earlier
  choices exactly; the button that would change nothing is disabled, by `allAre` with each tile's rule, which tiles
  report to a shared in-memory store, `reportAuto`/`useAutoCollapses`); at 768 px and up everything
  is expanded with no chevron, and the choices are kept. Edit mode keeps collapsed widgets slim, without the chevron.
  A widget's own rule (`useTileAutoCollapse`, `isCollapsed`'s `auto`): check-in's synced setting "Collapse after I
  close out the day" (`checkinSettings` `{ v: 1, collapseAfterClose }`, on by default, `CheckInSettings` above
  Reminders) collapses it while today's evening part is done (`checkinAutoCollapse`, from the data, so closing out on
  the Mac collapses it on the phone), unless the chevron was used today; at 3 a.m. it's a new day and it opens
  again, with nothing stored to clear. Collapsed widgets pause fast polling: `PollPause` (`src/lib/pollPause.ts`)
  around each tile's widget, read by remotes made with `fast` (live scores, TTC live, MiWay stop and route times,
  News): they load once if nothing is cached, then wait until expanded or the screen is wide again; slower ones
  (schedules, weather, alerts) carry on.
- Menu > Widget settings (`src/components/dashboard/WidgetList.tsx`): the dashboard's widgets in order (a "Hidden
  on mobile" pill), each opening its settings (`widgetSettingsView`: registry `Settings`, Hide on mobile, Remove
  widget with Undo), then Add widget (`AddWidgetList`) and Reset to default (Undo).
- Pencil: every widget but the greeting has `WidgetSettingsButton` (`src/components/dashboard/`) at the top right of
  its header: the Tile puts it in a plain widget's title row; a bleed widget places it in its own header, beside
  (never over) the weather alert badge, the league label or the trip photo credit. It reads `WidgetTileContext`
  (id, title, editing) from the Tile, is labelled "<title> settings", always visible with a 44px tap area (negative
  margin, so the header doesn't grow), stops presses reaching the card (its focus view, hold to edit) and is gone
  in edit mode. It calls `openMenuAt("widgets", el, { id, section })`: the menu opens straight at that widget's
  settings (a menu item's `deeper(target)` gives the levels), Back is the Widget settings list, X closes it all and
  focus returns to the pencil. `section` reaches the registry `Settings` as a prop (Transit: the current tab's ID,
  scrolled to; "add" with no tabs opens Add transit).
- Notification centre (`src/components/notifications/`, model `src/lib/notifyModel.ts`, tested in `notify.test.ts`):
  a bell in the greeting's header beside the theme toggle (44px; badge = unread, 99+, decorative: the count is in its
  label) opens a SlidePanel: the last 30 days newest first, Today / Earlier, each row the widget's icon, title, one
  line, time ("in 5 min" for one ahead), Open (marks read, opens the item) and Mark as read/unread; Mark all as read,
  Clear read (Undo); then "Notification settings", one row per widget with `Notifications`, opening its section
  (`openMenuAt("widgets", bell, { id, section: "notifications" })`). Widgets add with `notify({ id, widget, title,
  text, time, link? })` (`src/lib/notify.ts`; from an effect, never render): the id is stable for the event
  (`sports:<gameId>`, `birthday:<person>:<year>`), so adding it again anywhere changes nothing, and a read or cleared
  one stays so. Synced `notifications:inbox` `{ v: 1, items: { [id]: { widget, title, text, time, link?, read?,
  deleted?, at } } }`, merged per item (`src/lib/itemMap.ts`, shared with Fitness; sync.ts MERGES), so read state
  matches across devices; a new item's `at` is its event `time` (two devices write the same item; a later read or
  clear always wins), so its text must not depend on the moment. Clearing leaves a marker; everything is dropped 30
  days after its `time`. `link: { widget, target }` is opened by whoever registered `registerNoticeOpener(widget,
  fn)` last (My teams: `GameAlert`, so it works with the widget hidden); no opener, no Open button. Each option in a
  Notifications section is a `NotifyOption` (the switch, then "Also as a push notification", on by default, stored
  for the future push job, disabled while the option is off). Nothing is pushed yet.
- `src/lib/store.ts`: `useStored(key)` is the only way widgets persist data. Each key is one row in Supabase
  `user_data` (migration in `supabase/migrations/`), synced by `src/lib/sync.ts`: localStorage is the offline
  cache, Realtime + refetch on focus keep devices in step, last write wins on `updated_at`, and first sign-in
  uploads local keys insert-only (never overwriting cloud rows). Exception: keys with a merge in `sync.ts` `MERGES`
  (`checkin:`) are merged part by part (`src/lib/syncMerge.ts` `resolveRemote`, tested): their cloud rows are pulled
  and merged before each push, whichever side is newer, and written back (with a time newer than the cloud row, for
  the keep-newest trigger) only when the result differs. Edit with `updateStored` (the latest value), never a
  render's copy. `useStoredPrefix(prefix)` reads every key with a prefix. Without the env vars it runs local-only.
- Auth: `src/components/auth/` (sign-in gate, header sync status, Sign out panel). Email + password, one account
  made in the dashboard, sign-ups off. Client uses `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  (a publishable `sb_publishable_` key); never a secret / service_role key.
- `src/lib/useNow.ts`: the clock. Never call `new Date()`/`Date.now()` during render or in server
  components (Cache Components fails the prerender); use `useNow()` or call it inside event handlers/effects.
- `src/config.ts`: non-private settings only (home city coordinates, default home airports). Never a name: the
  greeting reads the profile.
- Theme setting: `src/lib/theme.ts` (`useTheme()`; system/light/dark in the `lifehq-theme` cookie). The inline
  script from `src/lib/themeScript.ts` sets `data-theme` on `<html>` before paint, so the root layout stays static
  (never read `cookies()` there). Use the `dark:` variant; it follows `data-theme`.
- App menu: `src/components/menu/`. `menuItems.ts` is the menu's registry (label, icon, optional current `Value`,
  sub-panel `Panel`); add a setting or module page = a panel component + one entry there. A panel goes deeper
  with `useMenuNav().push/pop` (`menuNav.ts`); a widget's settings belong in its registry `Settings`, not here.
- Focus views: `src/components/SlidePanel.tsx` is the one slide-in panel (dialog, focus, Esc/backdrop, a `sub`
  view, or a stack of them (deepest last), each with Back plus the same X: X closes the whole drawer at every level,
  Back goes up one, focus returns to what opened the level). Only each level's content area
  (`data-panel-scroll`, `position: relative`) scrolls: the dialog and its wrapper are `overflow: clip` and focus moves
  with `preventScroll`, so nothing can push the headers out of view. To bring something into view in a panel use
  `scrollIntoPanel(el)`, never `scrollIntoView` (it scrolls every ancestor). The menu and the trip, weather and sports views use
  it; a widget's "card + focus view" should too.
- Trips: `src/lib/trips.ts` holds the model (trips -> stops: flight/stay/activity, city + coordinates), `useTrips()`
  and the pure date logic (`pickTrip`, `countdown`, `stopToday`, `tripSections`, `routeSummary`...) shared by the
  trip card and weather. The trip panel's main view is the trips list (`TripList`) or one trip (Back to the list);
  forms slide over it as sub-views.
  Cities come from Open-Meteo geocoding (`src/lib/geocode.ts`, `CityField`). Old single-trip data under the
  `trip` key is read through `migrateLegacy` until the first edit writes `trips`.
- Airports: `src/data/airports.json` (OurAirports, public domain; IATA + scheduled service, large + medium) is
  generated by `node scripts/build-airports.mjs` (its `CITY` map fixes suburbs, e.g. PTY → Panama City) and loaded
  lazily by `src/lib/airports.ts`. Flights pick airports with `AirportField`, which stores the airport's city as the
  stop's place plus `iata`/`airport`; `useAirportMatching` fills that in for saved codes, and unknown codes are
  flagged on the stop. Rows carry an IANA zone (from mwgg/Airports, MIT; `src/lib/tz.ts` turns wall times into
  offsets). Home airports are the synced `homeAirports` list (Trip widget settings; default `config.homeAirports`).
- Flighty import: `src/lib/flighty.ts` parses the CSV in the browser (never uploaded or committed), groups flights
  into trips (leave home → land home; unchained 7+ day gaps split; connections < 12 h aren't destinations), and
  dedupes by Flighty ID (stop id `flighty-<id>`, refreshed on re-import) or flight number + date; the preview is
  `src/widgets/trip/FlightyImport.tsx`. Booking refs (`pnr`) stay hidden in the UI, out of logs and messages,
  and out of exports unless "Include booking refs" is ticked.
- Trip files: `src/lib/tripFile.ts` validates and converts the Import / Export JSON (one trip; ISO times with
  UTC offsets). Real trips live in `/private/` (gitignored) or in storage; never copy them into `src/`.
- City photos: `src/lib/cityPhoto.ts` (`useCityPhotos`) saves one Unsplash photo per city in the synced
  `cityPhotos` key (`{ version, cities }`; bump `VERSION` to clear them all once). The server picks the photo
  (`findCityPhoto`: "<city> <country> skyline" / "cityscape", top 3, prefers city scenes and a matching location);
  users can't change it.
  `/api/city-photo` and `/api/city-photo/download` (Unsplash's required download event) are server-only, need a
  signed-in session (`src/lib/server/auth.ts`) and use `UNSPLASH_ACCESS_KEY` (never `NEXT_PUBLIC_`). Images are
  hotlinked with plain `<img>` (not next/image), credited with `PhotoCredit`.
- Trip card: one level of cycling (`useSlideshow`, `CARD_SLIDE_MS` 6 s on the card (shared with My teams, same 1 s
  `CARD_FADE` crossfade), 5 s in the overview; `useSlideshowPause` pauses only while a mouse moves over it
  or keyboard focus is in it): several current/upcoming trips cycle (`activeTrips`), else one trip's
  `citySegments` (connections aren't cities; a one-city trip shows that city via `mainPlace`). The overview header (`TripPhoto`) cycles cities too; `SlideDots` jump. Tapping the card opens the
  shown trip, so its buttons stop propagation.
  Swipe: every slideshow (weather cities, the trip
  card and `TripPhoto`, My teams) also swipes on touch screens with the shared `useSwipe` (`src/lib/useSwipe.ts`, pure
  rules in `swipe.ts`, tested): left = next, right = previous, wrapping like the arrows (`wrapIndex`); touch only, a
  clearly sideways gesture only (`swipeLock`; the area is `touch-action: pan-y`, so vertical scrolling is never blocked),
  40 px or a quick flick (`swipeStep`); `data-swipe-follow` elements follow the finger a little and snap back (not with
  Reduce Motion); the click after a swipe is swallowed. A new slideshow spreads the hook on its card.
- Weather: `/api/weather?lat&lon` (`src/lib/server/weather.ts`) returns Open-Meteo current/hourly/8-day (cached
  10–15 min per location with `use cache`) plus WeatherAPI.com alerts (`WEATHERAPI_KEY`, server-only, cached 15 min;
  `alerts: null` if missing or failing). Pure logic (WMO code → `Condition`, alert severity/kind, local times) is in
  `src/lib/weatherModel.ts`; `src/lib/weather.ts` has the shared client cache (`useWeather`), saved cities (synced
  `weatherCities` key) and opt-in location (per device, never on load; Home from `config.home` otherwise). Order:
  location/Home, today's trip city, saved A–Z. Icons and the animated sky: `src/components/weather/`.
  The card's footer uses `CappedDots` (display only, never more than 4 dots + an ellipsis, so its width is fixed;
  the arrows cycle): one line from lg up (a narrow card shrinks "Add city" to its + icon); on phones the arrows
  and dots get their own row. `SlideDots` (tappable) stays on the trip and sports cards; sports opts in to
  `windowed={5}`: a sliding window of at most 5 dots on a narrow card (never more than fit on one line), end dot
  smaller when there are more that way, fixed width while cycling.
- Sports ("My teams"): one `SportsProvider` per source (`src/lib/server/sports/`: teams, schedule, live), chosen per
  league in `providerFor` (ESPN's site API for NHL/NBA/MLB/NFL/MLS/WNBA; TheSportsDB free key for CFL, by ID only,
  rate-limited, rounds cached and shared; HockeyTech for the PWHL with `HOCKEYTECH_KEY`, server-only, else
  TheSportsDB). Routes `/api/sports/{teams,schedule,live}`; `use cache` ~24 h teams, ~3 h schedules, ~30 s live.
  Shapes and pure logic (W/L/T/OTL, live window, local times, fallback colours) in `src/lib/sportsModel.ts`; the
  client (`src/lib/sports.ts`, on `src/lib/remote.ts`) keeps followed teams in the synced `sportsTeams` key and polls
  live scores every minute only while a shown team's game is (or should be) on (card favourites, an open overview). Logos are hotlinked, never
  committed. Shown on phones too: on a narrow card "Add team" shortens to "+ Add" (aria-label "Add team") so the
  footer and its tappable dots fit on one line. The overview banner is the venue's Unsplash photo (`useVenuePhoto`, "<venue> <city>" → city skyline).
  The card layers every favourite's `TeamBackdrop` and crossfades them; the overview's game snippet uses the
  opponent's logo (`logo` prop, `placement="center"`; `TeamLogo fill` sizes a logo by its box).
  Game start alerts: My teams' `Notifications` (`SportsNotifications`) has "Alert me 10 minutes before my favourite teams'
  games", on by default, in the synced `notifications.sports` key `{ v: 1, gameStart: { on, minutes: 10, push } }` (the future
  push job reads the same; nothing is sent yet). Each due alert is also a notification (`sports:<gameId>`; opens the
  team's overview through the banner's own panel). `GameAlert` (`src/components/sports/`, top of the dashboard, not in edit
  mode) shows from 10 min before until 5 min after the start (`dueGameAlerts` in `src/lib/sportsAlerts.ts`, pure, tested:
  favourites only, never postponed/canceled/over/time TBD, two at once in one banner, one game of two favourites once).
  Each favourite's games come from `useTeamGames` (the widget's cache, works with My teams hidden); from 20 min before
  a start, `useStartRecheck` asks `/live` (the league scoreboard) so a moved start or postponement counts. A game opens
  its team's overview (the banner's own panel); X closes all its games on every device (synced `alerts:sports`
  `{ v: 1, dismissed: { [gameId]: at } }`, pruned after 2 days). Screen readers: a polite live region whose text
  changes only when the set of games does (announced once, focus never moves); `.game-alert` slides in only with motion.
  Add to calendar: `src/lib/ics.ts` (pure) builds the .ics for both the one-time download (upcoming games only)
  and the subscribed feed `/api/sports/calendar/[league]/[provider]/[team].ics`: the only sports route without
  sign-in (calendar apps can't send the token), so it serves public schedule data only and checks the team
  against the provider's cached team list first. Google/Outlook links need https (disabled on localhost).
- Transit (title "Transit"; services named after their operator in plain text, no logos or wordmarks): data from the official GTFS feeds, built by
  `scripts/build-transit.mjs` (GO/UP: rail only; each distinct trip once with its dates; through trains linked; express
  stops marked. TTC and VIA Rail: see below; `--only via` rebuilds one agency and keeps the others) and published daily by `.github/workflows/transit-data.yml` to the `transit-data` branch
  (one commit, force-pushed; main never changes; `vercel.json` on main and on that branch keeps it from deploying). Each
  agency is checked alone (`checkFeed`): one that has already ended is rejected (the last good copy is kept), one that
  starts later is accepted; warns under 7 days left or a missing line. Schedules side by side: agencies publish the next
  file early, so `<agency>.json` lists files (`<agency>-<first date>-<hash>.json`, each with its dates); `pickSchedule`
  answers each service date from the newest file that has it (stop IDs are never mixed between files) and
  `pruneSchedules` drops a file only when every date it has left comes from a newer one (`scheduleFiles.ts` loads them;
  an old single-file copy still reads). Pure logic in `src/lib/transitModel.ts` (no imports: the script, server and `npm test` share it): service dates
  and GTFS times in the agency's zone (`TransitData.zone`, default `TRANSIT_ZONE` America/Toronto) whatever the device
  zone, shown in each station's own (`tz`, from stop_timezone), times past 24:00 (VIA's Canadian: "106:00"); a wall
  date's query looks back `lookBack` service days (the longest trip's days + 1; 1 for GO, so its results are unchanged)
  and, for a station west of the agency's zone, one ahead, keeping what falls on the station's local date
  (`onWallDate`); `upcoming` finds the next N within 14 days in one pass; `linkThroughTrips` (no feed trip runs past Union: a
  through train is two trips with the same service + block, second leaving Union within 15 min, only when the line
  changes), `skippedStops` (express = skips a stop another trip makes between the same two consecutive stops),
  `ridesFor` (only trains stopping at both, through trains included), `onWallDate` (yesterday's after-midnight trains),
  `cleanName` (station and destination names drop "GO"/"UP"; only the service's own name says GO Transit). Server: one `TransitProvider`
  per agency (`src/lib/server/transit/`, `gtfsSchedule` reads `TRANSIT_DATA_URL`, else this repo's `transit-data` branch
  via Vercel's system env vars, else a local `.transit-data/` build), merged in `index.ts`: IDs namespaced by agency
  ("go:UN"), shared stations merged ("metrolinx:UN"). Routes `/api/transit/{network,departures,trip,between}` (signed in).
  Tabs: one per service, registered in `src/lib/transitServices.ts` (`id` = tab ID, never changed: GO Transit's is
  "trains"; `name` = the operator, never a generic word like "Trains" (more regions and countries are coming), shown in
  settings and Add transit; `label` = the short default tab label ("GO"); one-line `description`; `region` { country,
  area }; `Icon`, `agencies`, `Scene`); a new service (MiWay, VIA Rail…) is one entry there plus its providers and data.
  Only services that work, no placeholders. A new widget has no tabs: "No transit yet" + "Add transit" (every service,
  under its region's heading, e.g. "Ontario, Canada", `servicesByRegion`; only regions with a service; several can be
  added at once); a rename changes only that tab's label (settings show "GO Transit · <name>"); tabs keep the order added and a new service never appears until the
  user adds it. Settings (synced `transit` key, pure logic in `src/lib/transitTabs.ts`, tested): `{ v: 2, tabs: [{ id,
  label?, hidden? }], byTab: { [id]: { home, view, favorites } } }`; saved v1 `{ home, view, favorites }` becomes the
  GO Transit tab (id "trains", added explicitly) until the first edit. Removing a tab (even the last, back to the empty state) only hides
  it: byTab and label are kept, so adding it back restores them. Settings: drag to reorder (dnd-kit sortable, handle
  only so the panel scrolls on touch, keyboard Space/arrows, announcements inside the panel), rename, remove with Undo,
  Add transit. The last tab used is per device in `lifehq-transit-tab` (not `lifehq:`, which sync uploads); the first
  tab otherwise. `serviceNetwork` narrows the network to a tab's agencies and hub; hooks filter departures and rides by
  agency. Networks may have no hub (`hub: null`, e.g. a subway): directions come from direction_id, boards and
  timetables group by line + direction, line diagrams start at the busiest end.
  Client `src/lib/transit.ts`: Nearest uses the weather widget's opt-in location and is computed on the device (never
  sent). Card (bleed, own title, the tab's `Scene` behind it: `src/components/transit/`, static, light/dark, text only on
  the sky or solid buttons, AA checked): a header tab bar (role=tablist, text labels, an inset underline on the selected
  one with the baseline on its wrapper so nothing overflows the row, arrow keys, shown whenever there's a tab, changes
  only when tapped), then smaller Home / Nearest / favourite chips. Both are a `ScrollRow` (`src/components/ScrollRow.tsx`):
  never a scrollbar (`no-scrollbar` utility, even with "Show scroll bars: Always"), never vertical scroll, swipes sideways
  with a soft fade at each edge that has more, and keeps the selected item in view (sideways only) until the user
  scrolls it; a ScrollRow inside a grid or flex row needs `min-w-0` or it widens the card instead of scrolling; by line at Union, else to/from Union; a day's service past midnight still counts as that day;
  out-of-date data says so. Panel (`src/widgets/transit/`, held by the card so it stays open while tabs change; opened
  for the service of the tab it came from): timetable, trip
  planner, our own line diagram, train stops, settings (Transit tabs, then each tab's own).
  Each service has a `kind` and its own `notice`, shown only with that service: GO Transit ("trips") has the Access and Use
  Agreement's legend and disclaimer (`TRANSIT_LEGEND`/`TRANSIT_DISCLAIMER`, verbatim); no GO/UP/Metrolinx logos or map
  artwork. Never put personal stations in code, tests or docs.
  TTC tab (`kind: "frequency"`, subway + LRT; buses/streetcars later): the build streams stop_times (`unzip -p` +
  readline), keeps every "Line N" route by name (Line 5/6 are route_type 0), groups platforms into stations by name
  (`ttcStationName`; no parent_station in the feed; a same-named stop > 800 m away stays apart; an interchange the feed
  names per line, e.g. Bloor + Yonge, within 150 m becomes "Bloor-Yonge") and stores per platform × service pattern (the
  set of service_ids on a date, so New Year's Eve is its own) the actual first/last train and per time-of-day band the
  middle 80% of gaps (`middleGaps`; one number when the range is ≤ 1 min). Logic in `src/lib/ttcModel.ts` (no imports,
  tested): `directionNow` (open → how often + that service day's last train after 9 p.m.; after midnight yesterday's
  service counts; closed → next first train), `liveAt`, `lineAlerts`, `badgeText` (black/white by contrast: the feed's
  white fails on Line 5/6). Station IDs are name slugs ("ttc:sheppard-yonge", stable across files); the server matches
  platforms across files by station + line + direction. Realtime from gtfsrt.ttc.ca (`TTC_RT_URL` overrides, for tests),
  decoded by our own `src/lib/gtfsRealtime.ts`: alerts (subway + streetcar feeds, rapid lines only, 60 s cache; any
  failure → 502 and the card says "Alerts are unavailable", never "No alerts"), live arrivals for Lines 1, 2, 4 only
  (polled Dec 2026: steady countdowns, but ~1 reply in 4 empty and Line 4 thin; so an empty reply never replaces the
  last good one, a feed > 2 min old is ignored, passed / > 60 min times dropped, and a platform needs ≥ 2 trains, else
  the schedule). Routes `/api/transit/ttc/{station,live,alerts}`. Card (`TtcCard`): status rows (`splitLineStatus`): a line with a current alert gets its own row, listed first; the rest share one row of badges + "No alerts" (each badge labelled "Line N, no alerts"; wraps when narrow; none if every line has an alert; "Alerts are unavailable" alone if they failed), Home /
  Nearest, each direction "Live 2, 7, 15 min" or "Every 4–5 min", "Closed · First train …"; before the first schedule
  starts it says when ("Schedule starts Sun, Dec 20"), never "Closed". No trip planner on this tab. Panel (`TtcPanel`):
  `TtcMap` (our own, from coordinates: drag, pinch, wheel, ± and Show all; a tap picks the nearest station within 22
  px; stations are focusable buttons; labels placed greedily without overlap; current closures dashed, stations with
  an alert ringed), a station sub-view (its trains, Make home), Now / Planned alerts. `SubwayScene`: a generic platform
  and train, no TTC logo, map artwork or livery. Notice: "Contains information licensed under the Open Government
  Licence – Toronto."
  VIA Rail tab (`kind: "intercity"`, region "Canada-wide": `Region.area` absent, listed above the provinces): the build
  keeps trains only (the Montréal airport shuttle bus, route_type 3, is out), ends the Maple Leaf at Niagara Falls,
  Ontario (`border`: stop code NIAG; the US stops are dropped), keys stations by stop code ("via:TRTO", stable across
  feeds), lines by route (every short name is "VIA Rail"), trains by number ("97-64" → "97"), stops its dates at
  feed_end_date (the calendars run to 2030) and keeps per-stop flags (`f`: NO_PICKUP, NO_DROP_OFF, ON_REQUEST: shown
  as "Getting off only", "Boarding only", "Request stop"; rides and departures respect them) and its ticketing IDs as
  published, never guessed (`book` = ticketing_deep_links web_url, trip `b` = ticketing_trip_id, e.g. "VIA97-64" for
  the Maple Leaf, station `tk` = ticketing_stop_id). Its times are in Toronto time, as GTFS says (checked Dec 2026: 750
  of 750 published times on 11 trains match viarail.ca read that way). tzdata 2026e has Manitoba, Alberta and BC on
  one offset all year (Vancouver UTC-7 in January); Node 24.24 (the Action), Node 26, Chrome 159 and Safari on macOS
  26.3 all have it (Dec 2026), but older devices may not, so a file whose stations span zones ships each zone's UTC
  offsets (`offsets`, `zoneOffsetsFor`, with `tzdata`; the build rejects offsets from tzdata older than `MIN_TZDATA`
  and keeps the last good copy). `zoneOffset` (data first, device fallback) drives `wallAt`/`instantOf` on the server
  and `clockIn`/`dayIn` on the client (`useNetwork` registers them with `addZoneOffsets`); only the zone's name
  ("PT") comes from the device. Book: `bookingUrl` (each value a URL-encoded one-item JSON array, times in UTC,
  `service_date` = the local date at the boarding station, which is what VIA's site searches by) on each `Ride` that
  has every ID; checked Dec 2026 that the linked results page lists that train first.
  `/api/transit/next?station=|from&to&after&limit` (`nextTrains`, `useNextTrains`: `after` rounded to 15 min) gives
  the next trains up to 14 days out in one request, with `direct` (any train links the two at all; direct trains
  only). Card (`ViaCard`): chips "Trip" (always first), favourites, Home, Nearest; favourites lead when there are any
  (until "Card shows first" is set). Trip: From / To shows the next trains without saving (the pair is kept per device
  in `lifehq-transit-trip:<tab>`, `useCurrentTrip`, until cleared); beside the title a star saves or unsaves it (unsave
  keeps it on screen under Trip, with Undo: `snapshot`/`restore`), swap, and X to clear back to an empty From, focused
  (`StationSearch focusKey`); clearing never deletes a favourite. Each trip's next 3 trains (`RideRow`: "Train 1 · Fri,
  Dec 19" (the date only when it isn't today there), "9:55 a.m. ET → 8:00 a.m. PT +4 days", `longDuration` from real
  elapsed time, on the times line, or on the train's line on a narrow card (`@md`); zones only when the ends' clocks differ) with `BookLink` ("Book", top right, a sibling of the row's
  button, new tab, noopener, label "Book train 66, Toronto to Montréal, on VIA Rail (opens in a new tab)"; gone once
  the train has left; the service's `site` when an ID is missing; never prices or availability). Home and Nearest: a
  station's next trains (no Book). "No trains in the next 14 days" / "No direct train between …", never "no more
  today". Footer, one line at 375 px: Timetable, "VIA website" (the service's `site`, new tab; "Website" on a narrow
  card, same aria-label), Plan a trip ("Plan trip"). Panel (`ViaPanel`): trip planner (Clear empties From and To and
  focuses From; Book on each train) and station timetable (no Book), each the next trains or one date's; a train's
  stops (`ViaTripStops`) in local time, the zone wherever its name changes, "+N days" from the day it left, and "Book
  on VIA Rail" when it was opened from a trip between two stations. Stations
  are picked with `StationSearch` (combobox; `searchStations`/`foldName`: accents and case ignored, "Montreal" finds
  "Montréal"), also in its settings. `IntercityScene`: a generic train in mountains and forest, no VIA logo, wordmark
  or livery. Notice: "Contains information licensed under the Open Government Licence – Canada."
  MiWay tab (`kind: "stops"`, Mississauga buses; the stop-based parts are generic so TTC and GO buses can reuse them):
  far too big to load whole (1.8 M stop times), so the build (`buildBus`) publishes each schedule as a folder
  `miway-<first date>-<hash>/` (listed in `miway.json` like the files): `index.json` (dates, service_id → dates, routes
  with their label + direction variants, stops `[id, sign number, name, lat, lon, directions, boarding]`; ~250 KB, 65 KB
  gzip), `stops/<id>.json` (only departures you can board: pickup_type 1 never appears; per route + label + direction +
  headsign + service_id: delta-encoded minutes, trip IDs (as delta numbers when all numeric) and stop_sequence; median
  0.6 KB gzip, max 4 KB) and `routes/<id>.json` (per label + direction: the usual stop pattern, the headsign, a
  simplified shape). A request reads one stop or route file. Pure logic in `src/lib/busModel.ts` (tested, `bus.test.ts`):
  `busLabel` (a headsign's own branch label, "14A" on route 14, never grouped with the main route), `directionOf`
  (the headsign's N/S/E/W/L letter → "Eastbound", "Loop"), departures keyed trip + service date + stop_sequence (a trip
  can pass a stop twice: both shown), `mergeLive`: a time is "Live" only when its trip has a bus in VehiclePositions and
  an update at that stop_sequence (TripUpdates also lists unstarted trips at scheduled times); cancellations and
  skipped stops apply on every trip; a feed over 2 min old, or a failed fetch, means scheduled times and the card says
  so. `groupArrivals` keeps the next 3 buses you can catch per label + direction (cancelled ones among them, marked).
  Server `src/lib/server/transit/bus.ts`: realtime (TripUpdates + VehiclePositions, alerts) fetched on the server only,
  once per 30 s (alerts 60 s) and shared; `MIWAY_RT_URL` replaces the feeds' base for tests (`/trips`, `/vehicles`,
  `/alerts`). Data files: `fetchDataFile` tries twice (raw.githubusercontent.com can 429 Vercel), then the last copy of
  that stop or route; only then "the schedule isn't available", never "no buses". Routes `/api/transit/bus/{network,
  stop,day,route,alerts}`; `TRANSIT_TEST_CLOCK=1` lets tests pass `at` to `stop`. Card (`BusCard`): chips for saved stops
  and Nearest (on the device; stops with no boarding left out), rows "23 Eastbound: 4, 19, 34 min" (soonest first,
  clock times past an hour, live ones marked), an alert badge when a shown route or the stop is affected; with no stops
  saved, the stop search and Near me. Panel (`BusPanel`): Stops (search by name, intersection or sign number, each with
  its direction; "Drop-off only" marked), Routes (its stops in order per direction on our own `RouteMap`, with its buses
  now), Alerts; a stop's buses (Save stop) and its timetable by date. Settings (`BusSettings`): saved stops (synced
  `byTab[tab].stops: [{ id, name? }]`; add, rename, drag to reorder, remove with Undo) and what the card shows first.
  `BusScene`: a generic pale bus on a suburban street at dusk, no MiWay or City logo, wordmark or livery. Terms: the
  City of Mississauga Terms of Use (open licence; whoever passes the data on includes the Terms or their URL, no
  endorsement or City marks): linked in the notice and in the data branch's README, with an archived copy (the City's
  PDF link is dead since Dec 2026).
- Profile (Menu > Profile, the first item; `src/components/profile/`, pure logic in `src/lib/profileModel.ts`): synced
  `profile` key `{ v: 1, fullName?, preferredName?, notifyEmail?, phone?: { country, e164 } }`, edited as a draft and
  saved with Save (inline errors, focus to the first). The greeting uses the preferred name, then the first name, then
  none (`greetingName`). Notification email: the sign-in email unless "A different email" (never touches auth). Mobile:
  country `<select>` (names from `Intl.DisplayNames`, codes in `src/data/callingCodes.ts`) + number → E.164 (`toE164`).
  A different email and the phone always say "Not verified yet": verification will be written by the server only (a
  table users can read, not write) once sending exists; never store a verified flag in `user_data` (`readProfile`
  drops any). Tests use example.com and 555 numbers only.
- Time zone (for reminders only; dashboard clocks follow the device): its own synced key `timezone`
  `{ v: 1, zone, home, keptFor? }` (`src/lib/timezoneModel.ts`, hooks in `src/lib/profile.ts`). Filled from the
  device (`Intl`, never location) the first time, only once sync is `ready` (a new device must not overwrite it).
  `home` is set by that fill or by hand, never inferred. `zonePrompt`: none when the zones match or `sameClock`
  (same offsets now and for ~120 days, e.g. Toronto/New York); device zone = home → "Welcome back. Switch to Toronto
  time?", else "Looks like you're travelling. Update your time zone to Madrid?". `ZoneBanner` on the dashboard shows it
  only after a pointerdown/keydown on this device since its zone was seen, never switches by itself; Keep sets
  `keptFor` (all devices), cleared only when a device that was in that zone (per device `lifehq-device-zone`) moves to
  another (`deviceMoved`); X is per device (`lifehq-tz-dismissed`). Profile shows the same as a bubble with Update for
  as long as the zones differ. `TimeZoneField`: searchable `Intl.supportedValuesOf("timeZone")` (city, zone, time
  there) + a button for this device's zone.
- Reminders (check-in widget's registry `Notifications`, `src/widgets/checkin/ReminderSettings.tsx`; nothing is sent yet,
  and the panel says so): synced per topic, `notifications.checkin` (`src/lib/remindersModel.ts`, pure, for the
  future server job): `{ v: 1, time: "08:00", timeAt?, evening: { on: false, time: "19:00", at? }, pauseUntil?,
  channels: { push|text|email: { level, days, at? } } }`, all Off by default. Levels: Off, Light (Sun), Average
  (Wed + Sat), Persistent (every day); the top choice sets every usable channel (text needs a phone), "Custom" when
  they differ; days editable per channel. `dueReminders` works in the profile zone on LifeHQ days (`zoneTime.ts`:
  a day ends at 3:00 a.m.), compares check-in dates (the `checkin:<date>` keys, either part counts), never instants:
  morning = no check-in from the day after the channel's previous reminder day through today (a Wednesday check-in
  doesn't skip Saturday); evening nudge = today's evening part not done. Each kind and channel keeps the date it was
  last sent for and skips when today is the same or earlier (no 20-hour rule: Toronto 7 p.m. → Madrid 7 p.m. next day
  is 18 h). A channel/time changed after today's time waits for the next one. `describeReminders`: the summary line.
- Check-in (`src/widgets/CheckInWidget.tsx`, bleed, title "Check-in"; parts in `src/widgets/checkin/`; pure logic in
  `src/lib/checkinModel.ts`, tested in `checkin.test.ts`): one synced key per day, `checkin:<YYYY-MM-DD>`, the LifeHQ
  day on the device that saved it (its own zone, never the profile's: kept on Toronto in Madrid, 8 a.m. there is 2 a.m.
  in Toronto); a day ends at 3:00 a.m. `{ v: 2, morning?: { at, priorities: [{ id, text, done?: { done, at } }] },
  evening?: { at, mood?, energy?, line?, gotDone? } }` (gym days are Fitness's: an old `gym` stays in the row as stored,
  read by nothing but Fitness's one-time move, and closing out again keeps it). Older `{ mood, energy, gym, top3,
  savedAt }` read as both parts (`readDay`), rewritten only when that day is edited (`editable`); their top 3 are never
  offered again or counted as finished. `mergeCheckIn`: newer morning, newer evening, per priority the newer tick.
  Card states (`cardPhase`): morning ("What matters today?", up to three, "Left from yesterday … Add to today", never
  added by itself), day (tick off, saved at once; the circle shows done or not, the word is for screen readers only; "Change
  priorities" on the progress line), evening from 5 p.m. ("How did it go?", Close
  out primary; with no priorities the panel asks "What did you get done?"), closed ("That's a full day.", `recap`,
  `weekNumbers` Monday to today, Edit, See history). It holds its day and evening/not while a text field has focus or
  there's unsaved morning text. "Finish yesterday" when yesterday was set but not closed. Streak: 14 suns (top half
  set, bottom closed, today underlined; a day counts with either half; today never breaks it), each sun labelled for
  screen readers. Close out (SlidePanel): ticks, Mood/Energy 1–5 (press again to clear), one line, all optional;
  unsaved answers stay on the device (`lifehq-checkin-draft:<date>`, not synced) until "Save and finish". History:
  past days newest first, read only, except yesterday (opens Close out). `CheckInScene`: sky and hills stretch, the
  sun sits at 72% (low in the morning, setting in the evening, with rays when closed; `.checkin-rise` once on close,
  none with reduced motion). No reserved height: the card is as tall as its content in each state, and the footer follows it (no `mt-auto`), so
  when a taller neighbour stretches the row the extra space goes below the footer. Reminders read it through `dayStatus`.
- News (`src/widgets/NewsWidget.tsx`, title "News"; parts in `src/widgets/news/`): headlines from the outlets' own
  RSS feeds. Outlets live in one registry, `src/lib/newsSources.ts` (pure; outlet → sections, each with a `topic`: top,
  canada, toronto, world, business, tech, sports, entertainment; custom feeds are "Your feeds"); adding an outlet is one
  entry there. Every feed was checked in Dec 2026 (CBC, Global, Globe and Mail, Toronto Star, CTV, Sportsnet, BBC,
  Guardian, NYT, NPR, Al Jazeera, DW, France 24, The Verge, Ars Technica); a feed is fetched only once ticked. These
  are for personal, non-commercial use: **each outlet's terms need review before LifeHQ is shared with anyone else**
  (some, e.g. Al Jazeera, don't allow third-party apps). A per-outlet `timeFix` corrects a feed's times (CTV:
  "utc-mislabelled", UTC written with -0400, so the offset is ignored); a time still > 10 min ahead is shown as now
  (fallback only). Headlines are shown exactly as the feed has them (entities decoded, whitespace collapsed), never
  rewritten: card = headline only; panel = the feed's summary (HTML removed, cut at a word with "…") and the link.
  Articles are never fetched or copied. Images come from the feed only (`itemImage`: media:content, media:thumbnail,
  an image enclosure, then the first `<img>` in the summary HTML, as CBC has it, read before stripping; 1×1 tracking
  pixels skipped), hotlinked with no referrer, never stored; http is upgraded on an https page (`displayImage`). Pure logic in `src/lib/newsModel.ts` (`parseFeed` RSS/Atom/RDF, `buildStories`: same link
  once, same story across outlets once with "Also in" (most words shared, within 48 h; the first to publish leads),
  `filterStories`, `timeAgo`), tested in `news.test.ts`. Server: `src/lib/server/news.ts` (`loadFeed`, `use cache`
  ~15 min per feed, failures 1 min; all feeds at once, a failure never blocks the others and is named in `failed`),
  `/api/news` and `/api/news/check` (signed in). Every fetch, built-in or custom, goes through
  `src/lib/server/safeFetch.ts`: http(s), ports 80/443, no credentials, the host resolved and every address checked
  public (`src/lib/netAddress.ts` `isPublicAddress`: no private, loopback, link-local/metadata, CGNAT, ULA, mapped
  private), then the socket connects to that checked address (pinned `lookup`, fresh agent), on every request and
  each of up to 3 redirects; 6 s timeout, 2 MB cap. `NEWS_TEST_ORIGIN` (tests only) sends built-in feeds to a local
  fixture and lets only that origin through. Settings: synced `news` key `{ v: 1, sections, custom: [{ id, url, name
  }] }`; empty → "No news yet" + "Add sources" (outlets grouped Canada / International, each expands to its sections,
  ticks save at once); the pencil has the same list plus "Add a feed by URL" (checked on the server, its name shown,
  then Add). Card (bleed): a 128px band of `NewsScene` with the title and pencil, topic chips (All + the topics
  chosen, a `ScrollRow`) with More at the end of that row, the newest 4 (source · how long ago · headline, 3 lines max, new tab, noopener; `Thumb` on
  the right, 64px on phones, 72px from sm), failed sources named; More → `NewsPanel` (search, topic and source
  filters; 64px thumbnails). Empty: the scene fills the card, "No news yet" and "Add sources" on its sky. Opened
  headlines are dimmed, on this device only (`lifehq-news-read`, not synced). `NewsScene`
  (`src/widgets/news/NewsScene.tsx`): a windowsill at sunrise with a folded newspaper, an open book and a coffee cup
  (no logos or paper names); sky, hills and sill stretch, the sun and still life keep their shape, anchored right;
  the steam drifts (`.news-steam`, none with reduced motion). No image, or one that fails: `SceneTile`, a crop of
  the same scene (still), the thumbnail's size, so rows stay even. Text on the scene is AA in both themes (checked).
- Fitness (`src/widgets/FitnessWidget.tsx`, title "Fitness"; parts in `src/widgets/fitness/`): gym days ("Gym
  today?"), workout logging with PRs worked out from the logs, and an exercise library (no weigh-ins yet). Gym days
  (`src/lib/gymModel.ts`, tested in `gym.test.ts`): synced `fitness:gym` `{ v: 1, items: { [date]: { answer?:
  went|going|rest, auto?, before?, finished?, at } } }`, one per LifeHQ day on the answering device (like check-ins), merged per
  day; a clear keeps the item without `answer`. Card: `GymAnswer` (`src/components/fitness/`, shared with the banner):
  "Gym today?" Went / Going / Rest (48px; 44px from 768px with a mouse, `md:pointer-fine:`; one row, `aria-pressed`, press again to clear, changeable all day); still
  Going from 5 p.m. to 3 a.m. → "Did you make it?" Went / Rest (`gymQuestion`). Logging uses `markLogged`
  (Went, `auto`, remembering `before`) and `markUnlogged` (all of a day's logs gone: `before` back, unless Went was
  tapped); "Finish workout" sets `finished` (`setFinished`), and `inProgress` is a log after it. The week strip (`gymWeek`, Monday to Sunday): Went filled with a tick, Rest a moon, Going a dashed accent
  ring (today only; a past Going is no answer), no answer an empty ring, dashed ahead; the whole strip is one button
  opening "This week" (each day so far: Went / Rest, today also Going). `goalLine`: "2 of 3 this week" ("· Goal met"),
  or "2 gym days this week" with the goal Off; no guilt wording. Move from check-ins (`migrateGym`, `useGymMigration`
  in `GymAlert`, so it runs with the widget hidden): each `evening.gym` → went = Went, rest and skipped = Rest, `at`
  from the check-in (two devices write identical items), never over a day Fitness has; runs whenever check-ins change,
  writes only when something is new. Gym reminder (Fitness `Notifications`, `GymReminderSettings` = the check-in's
  `ReminderSettings` with a `topic`: synced `notifications.fitness`, same shape, 6 p.m., no evening nudge, all Off):
  `dueGymReminders`: a channel's day (Light Sun, Average Wed + Sat, Persistent daily), at or past the time in the
  profile zone (its LifeHQ day), today unanswered or still Going, never twice a date, a change after the time waits.
  Until push exists, `GymAlert` (top of the dashboard, not in edit mode) shows a banner with `GymAnswer` when any
  channel is due, plus a notification `fitness:gym:<date>` (time = the reminder time there, so one per day on every
  device); X is synced (`alerts:fitness`, pruned after 2 days). Exercises: Free Exercise
  DB (github.com/yuhonas/free-exercise-db), **exercise data public domain (The Unlicense); its images are not used**
  (the project says not to assume they're public domain, its issue #13), so we draw our own `BodyMap` (front and back
  figure, primary muscles full teal, secondary lighter, one labelled image for screen readers). `node
  scripts/build-exercises.mjs` (pinned to a release, v1.1.0, 887 exercises) writes `src/data/exercises.json` (trimmed:
  no images; source and licence inside), loaded lazily (`loadExercises`, like airports). `src/lib/exerciseMap.ts`
  (pure, tested in `exerciseMap.test.ts`, the one place for the mapping): muscles → Chest, Back (lats, middle back,
  traps), Shoulders (+ neck), Biceps, Triceps, Forearms, Core (abs, lower back), Glutes (+ abductors), Quads
  (+ adductors), Hamstrings, Calves, plus Full body for cardio/plyometrics/olympic/strongman or 3+ primary parts; the
  muscle filter matches primary parts only. Equipment → Machine, Cable, Free weights (dumbbell, barbell, kettlebells,
  e-z bar, medicine ball), Bench (from the name: bench/incline/decline; the source has none), Bands, No equipment; foam
  roll, exercise ball and "other" get no chip and show their own word. Record type from the data: cardio, stretching or
  a static hold → time; body only → reps; else weight × reps; changeable per exercise (synced `fitness:types`).
  `filterExercises` (muscle AND equipment AND every search word, accents ignored, Saved, Logged) and `dailyPick` (the
  group rotates daily through all 12; a stable pick among beginner/intermediate strength exercises). Settings
  (`src/lib/fitnessModel.ts`, tested in `fitness.test.ts`): synced `fitness` `{ v: 1, goal: 3 (0 = Off), unit: "lb",
  distance: "km", detail: "simple", rest: 0 (60/90/120) }` (last write wins; distance is its own unit, so lb with km
  works); item maps `fitness:saved` (`{ on, at }`) and `fitness:types` (`{ kind?, detail?, at }`: the record type and
  the Simple/Detailed override per exercise, `detailFor`). Logs (`src/lib/logModel.ts`, tested in `logs.test.ts`):
  synced `fitness:logs` `{ v: 1, items: { [id]: { ex, kind, date, time, sets: [{ kg?, reps?, sec?, km?, warmup? }],
  note?, from?: "pr", at, created } } }`, one entry per exercise logged; `date` is the LifeHQ day (3 a.m.), `time` when
  it was done. Every `fitness:` key is in `sync.ts` MERGES (`mergeItems`, `src/lib/itemMap.ts`: per item, newer `at`
  wins, ties broken the same on every device), so logs from two devices both stay; a delete keeps `{ deleted, ex, at }`
  for a year (`TOMBSTONE_MS`; pruned only on a local write, never in a merge); Undo writes the old copy with a newer
  `at`. Weights are kg and distances km, exact (`KG_PER_LB` = 0.45359237, `KM_PER_MI` = 1.609344, never rounded when
  stored); the display rounds (185 lb → 83.9 kg → 185 lb). Simple is identical sets (`fromSimple`/`toSimple`; Simple
  is offered only while the sets are identical, so switching never loses anything); `prefill` copies my last log of
  that exercise (else 3 × 10, or 10:00), so most logs are one tap on Save; `nextSet` copies the row before (not the
  warm-up). PRs (`prsOf`, `recordsOf`): per exercise, working sets only (warm-ups never count), ordered by day then
  when logged: heaviest (then more reps at that weight), most reps, longest time, and with distance longest distance
  and fastest pace (min/km or min/mi by the distance unit); a log beats every earlier one (an exact tie isn't a PR;
  the first log is the first record); compared in kg, so units never make or break one. `workoutOf`: a day's logs
  (exercises, working sets, minutes from the first log to the last). Hand-entered PRs (`fitness:prs`, read by nothing
  else now) move into logs once (`migratePrs`, `useLogMigration` in `GymAlert`): id `pr-<id>`, one set, date, note
  and times kept, never over a log or its delete marker. Card (bleed): the empty state (the full scene, "Your gym
  week", "Gym today?", the buttons) only until the first gym answer or log (`everAnswered`), so it never empties on a
  Monday; else a 128px scene band with the title and pencil, "Gym today?", the week strip with the goal line (from a
  36rem card, `@xl`, i.e. 50% and up on a wide screen: the two share a line, question left, week right, and gaps and
  padding tighten, so it stays no taller than its neighbours; narrower cards stack them), Exercise of the day (opens it), the buttons (Log workout primary, "Saved · N" when anything is saved (opens the library with
  Saved on; Browse turns it off), Logs with any log, Browse exercises; in every state, wrapping on a narrow card),
  then today's workout while in progress ("Today's workout: 3 exercises · 24 min", opens Log workout) or the latest
  PR in one line with `FlexIcon` ("New PR: Bench press, 185 lb × 5, Tue"; opens it). One SlidePanel, its root the
  library, Log workout or Logs: Log workout (`LogPicker`: today's workout with Finish workout, then Saved, Recent and a
  search of the library) → `LogForm` (last time; Simple / Detailed (saved per exercise); Simple: 48px steppers for
  sets, reps and weight (`weightStep`: 5 lb / 2.5 kg) or min:sec, numbers large; Detailed: set rows, + Set, warm-up,
  remove, distance and pace for cardio, note, and the rest timer after + Set when on (countdown, Skip, a soft WebAudio
  chime and `navigator.vibrate`; no animation with Reduce Motion); record type and date (never ahead) under "More";
  sticky 48px Save) → toast "Logged X" or "· New PR: heaviest". Finish workout → `WorkoutSummary` (exercises, sets,
  minutes, new PRs). Logs (`LogsView`): By exercise (each with its top record → the exercise) / By day (the Went /
  Rest answer, each log with New PR, edit, delete with Undo), search and muscle chips for both. An exercise (save
  star, equipment, level, record type, body map, records from logs: each PR kind, a trend of the best set from 3
  logs, history newest first with New PR, edit and delete with Undo, Log; numbered steps). Deleting a day's last
  log calls `markUnlogged`; its Undo `markLogged`. Settings (`FitnessSettings`): gym days per week (Off, 1–7),
  Weight lb/kg, Distance km/mi, Logging detail, Rest timer.
  `FitnessScene`: a dumbbell resting on the horizon with the sun rising behind it (the logo's echo), a kettlebell and a
  bench; static. Text on it AA in both themes (checked).
- Birthdays (`src/widgets/BirthdaysWidget.tsx`, title "Birthdays", bleed; parts in `src/widgets/birthdays/`; pure logic in
  `src/lib/birthdayModel.ts` and `src/lib/vcard.ts`, tested in `birthdays.test.ts`; made-up names, example.com and
  555 numbers only, never a real .vcf in the repo). People: synced `birthdays:people` `{ v: 1, items: { [id]: { name,
  birthday: { month, day, year? }, phones: [{ number, label? }], email?, note?, fav?, source: import|hand, uid?,
  edited?: [name|birthday|phones|email], created, at } } }`, merged per person (`itemMap.ts`, sync.ts MERGES). A delete
  leaves `{ deleted, match, at }` for a year: `match` holds only hashes of the UID and of name + month-day, never the
  name. Dates are calendar dates in the profile time zone (`useBirthdayToday`; never the 3 a.m. LifeHQ day: at
  12:30 a.m. on the day it's "Today"); Feb 29 is Feb 28 in other years, on the card and for the alert. Import
  (`ImportView`): a .vcf read in the browser, streamed (`file.stream()`) through a Web Worker (`readVcf` +
  `vcf.worker.ts`, `VcfReader`), so a 60 MB export with photos never freezes the page: "Reading contacts… 42%" (bytes
  read) and Cancel; no size limit; a failed read says so. Linear: a property's name, parameters and quoted-printable
  are decided from its first line; skipped ones (PHOTO, ADR, NOTE, X-…) drop their folded lines without building a
  string, kept ones are joined once (an array). Pieces may split a fold, a CRLF or a UTF-8 character (`VcfReader`:
  vCard 2.1/3.0/4.0, folded lines, quoted-printable,
  base64, escapes, groups, `tel:` URIs; BDAY with or without year, `--MM-DD`, times, text dates, Apple's 1604 or
  X-APPLE-OMIT-YEAR = no year); only FN/N, BDAY, TEL, EMAIL and UID lines are ever decoded, and a card without a
  usable birthday (or a name) is dropped as soon as its END is read. The preview lives in the component's state only
  (never stored or synced; Cancel, Back or closing drops it): "N people with birthdays found", each ticked except
  "Previously removed" (a deleted person matched by UID or name + birthday: added back only if ticked); "Already
  added" / "Update" otherwise. Matching: UID, else name (case, accents and spaces ignored) + month-day; an imported
  person's id is a hash of the same, so two devices importing one file never duplicate; a re-import never touches
  `edited` fields, the favourite or the note. The import screen says where to export from (Mac, iCloud, Google,
  Outlook). Card: 4 people (`cardPicks`, `CARD_MAX`; up to `CARD_FILL_MAX` 8 with spare height in its row, the extras from
  Coming up): today's first ("Today is Alex's 30th birthday!", the
  ordinal only with a year; "Send them a message" when there's a phone; favourites first, more than 4 → "+2 more
  today", opening the list), then at most 1 from Recently (last 7 days, the most recent), then Coming up for the rest;
  each person once, favourites starred, a heading only when its section has someone; "View birthdays" and Add. Empty: the full scene, Import contacts and Add a birthday. Panel (`BirthdaysPanel`, shared by
  the card and the banner): search, sort by next birthday or name, Favourites; a star on every row (44px, `aria-pressed`, "Favourite
  Alex" / "Unfavourite Alex", filled `text-sun` or outline; toggles at once, never opens the person or moves the
  row; unstarred under the Favourites filter, the row stays until the filter is turned off (`filterPeople`'s `keep`),
  with Undo); while "Notify me on favourites' birthdays" is off, a hint above the list, "Turn on notifications for
  favourites", closes the panel and opens that section; a person (date, age, days until,
  star, contact options, Edit, Delete with Undo); Add / Edit (`PersonForm`, inline errors); "Message <name>"
  (`ContactOptions`: per number "Send a text", an `sms:` link with "Happy birthday!" filled in, `&body=` on Apple
  devices, `?body=` elsewhere, and Copy number; Send an email, `mailto:`). Notifications section
  (`BirthdayNotifications`): "Notify me on favourites' birthdays", synced `notifications.birthdays` `{ v: 1,
  favourites: { on: false, push: true } }`, off by default. `BirthdayAlert` (top of the dashboard, beside the game
  alerts, not in edit mode): starred people only, from 8:00 a.m. in the profile zone until midnight there
  (`dueBirthdayAlerts`; a first open later that day still shows it, a missed day never does), with Send them a
  message; also a notification (`birthday:<id>:<year>`, its time 8:00 there, so the same on every device), which it
  opens (it registers the "birthdays" opener, so that works with the widget hidden). X closes it on every device
  (synced `alerts:birthdays`, pruned after 2 days). `BirthdayScene`: a cake with candles and a few balloons at
  sunrise; under 20rem the cake alone, smaller (the header wraps its buttons there); the flames flicker
  (`.bday-flame`), nothing moves with reduced motion.
- Toasts render inside the open modal panel (the page behind a `showModal` dialog is inert).
- Theme: colour tokens in `src/app/globals.css` (`bg surface sunk ink muted line accent sun sun-fill good warn danger`;
  `sun` for text/icons, `sun-fill` for shapes), with light and dark palettes. Reuse `.card .label .field .btn
  .btn-primary .btn-ghost .icon-btn .menu-row`. Destructive actions confirm with
  `ConfirmDialog` (never `window.confirm`) and can offer Undo via `Toast`. Date/time inputs use `DateTimeField`
  or `.field-date` (iOS Safari sizing fixes).

## Rules
- The repo is PUBLIC (recruiters may read it). Never commit secrets or personal data:
  - keys go in `.env.local` (gitignored); the Supabase anon key is fine client-side, the service role key never is
  - check-ins, trips, weigh-ins, schedules etc. live in storage/Supabase, never hardcoded or seeded in code
- Before finishing a change, run `npm run lint`, `npx tsc --noEmit` and `npm test` (pure logic, `node --test` on
  `src/**/*.test.ts`, made-up data only), and check it in `npm run dev`.
- Small, focused commits with clear messages. Ask before pushing.
- Justin titles himself "engineer". He knows React/Next.js well (led a full site migration); skip basics.
- He often dictates, so expect transcription typos in requests; ask when something is unclear.

## Roadmap
1. [x] Widget shell, check-in, trip countdown, live weather (Open-Meteo, no key)
2. [ ] Supabase: sign-in, tables for check-ins / weigh-ins / trips, swap `store.ts` to Supabase with realtime
3. [ ] Deploy to Vercel; install on phone
4. [ ] Sports calendar: Maple Leafs, Raptors, Blue Jays, Bills, Tiger-Cats (find data sources; NHL/MLB have
       public schedule data, others likely need a third-party API)
5. [ ] Push notifications (game starts, check-in reminder, trip/flight reminders). Reminder settings and rules are
       built (`remindersModel.ts`, `sportsAlerts.ts` with an on-dashboard banner); sending, verification and the
       server job are not.
6. [ ] Later: subscriptions tracker, calendar, music, trip photo gallery, realtor.ca listings
Known platform limits: no unified iMessage feed on iPhone; Spotify web playback needs Premium;
no official YouTube Music playback API.
