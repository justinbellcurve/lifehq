import { CakeIcon, CheckCircleIcon, CloudSunIcon, DumbbellIcon, NewspaperIcon, PlaneIcon, TrainIcon, TrophyIcon, WaveIcon } from "@/components/icons";
import type { WidgetDefinition } from "./types";
import { GreetingWidget } from "./GreetingWidget";
import { CheckInWidget } from "./CheckInWidget";
import { CheckInSettings } from "./checkin/CheckInSettings";
import { ReminderSettings } from "./checkin/ReminderSettings";
import { WeatherWidget } from "./WeatherWidget";
import { TripWidget } from "./TripWidget";
import { SportsWidget } from "./SportsWidget";
import { HomeAirportSettings } from "./trip/HomeAirportSettings";
import { TransitWidget } from "./TransitWidget";
import { TransitSettings } from "./transit/TransitSettings";
import { NewsWidget } from "./NewsWidget";
import { SportsNotifications } from "./sports/SportsSettings";
import { NewsSettings } from "./news/SourcePicker";
import { FitnessWidget } from "./FitnessWidget";
import { FitnessSettings } from "./fitness/FitnessSettings";
import { GymReminderSettings } from "./fitness/GymReminderSettings";
import { BirthdaysWidget } from "./BirthdaysWidget";
import { BirthdayNotifications } from "./birthdays/BirthdayNotifications";

/**
 * Every module on the home screen. Order here = the default order (each person can reorder, remove
 * and add back; see src/lib/dashboard.ts). A widget new here shows up at the end for everyone.
 * New feature = new component in src/widgets + one entry below (optional `Settings` for its own
 * settings; Hide on mobile and Remove come free).
 */
export const widgets: WidgetDefinition[] = [
  { id: "greeting", title: "Greeting", description: "Date, time and the menu.", Icon: WaveIcon, width: { min: 12, def: 12 }, fixed: true, Component: GreetingWidget },
  {
    id: "checkin",
    title: "Check-in",
    description: "Set your day in the morning, close it out at night.",
    Icon: CheckCircleIcon,
    width: { min: 6, def: 9 },
    bleed: true,
    Component: CheckInWidget,
    Settings: CheckInSettings,
    Notifications: ReminderSettings,
  },
  {
    id: "weather",
    title: "Weather",
    description: "Now and the week ahead, for home, your trip and saved cities.",
    Icon: CloudSunIcon,
    width: { min: 3, def: 3 },
    bleed: true,
    Component: WeatherWidget,
  },
  { id: "trip", title: "Trip", description: "Countdown to your next trip, its flights and cities.", Icon: PlaneIcon, width: { min: 6, def: 6 }, bleed: true, Component: TripWidget, Settings: HomeAirportSettings },
  {
    id: "sports",
    title: "My teams",
    description: "Live scores, next games and results for your teams.",
    Icon: TrophyIcon,
    width: { min: 3, def: 6 },
    bleed: true,
    Component: SportsWidget,
    Notifications: SportsNotifications,
  },
  {
    id: "transit",
    title: "Transit",
    description: "Next scheduled trains at your station, and your saved trips.",
    Icon: TrainIcon,
    width: { min: 3, def: 6 },
    bleed: true,
    Component: TransitWidget,
    Settings: TransitSettings,
  },
  {
    id: "news",
    title: "News",
    description: "Headlines from the outlets you choose, linking to their sites.",
    Icon: NewspaperIcon,
    width: { min: 3, def: 6 },
    bleed: true,
    Component: NewsWidget,
    Settings: NewsSettings,
  },
  {
    id: "fitness",
    title: "Fitness",
    description: "Gym today? Your gym week, workout logs, PRs and an exercise library.",
    Icon: DumbbellIcon,
    width: { min: 3, def: 6 },
    bleed: true,
    Component: FitnessWidget,
    Settings: FitnessSettings,
    Notifications: GymReminderSettings,
  },
  {
    id: "birthdays",
    title: "Birthdays",
    description: "Today's birthdays and the next ones coming up, from your contacts or added by hand.",
    Icon: CakeIcon,
    width: { min: 3, def: 6 },
    bleed: true,
    Component: BirthdaysWidget,
    Notifications: BirthdayNotifications,
  },
];

/** The widgets people can move, remove and add (all but the fixed greeting). */
export const movableWidgets = widgets.filter((w) => !w.fixed);
export const widgetById = new Map(widgets.map((w) => [w.id, w]));
/** A widget's width limits and default (an unknown id: half, any width). */
export const widthSpec = (id: string) => widgetById.get(id)?.width ?? { min: 3 as const, def: 6 as const };
