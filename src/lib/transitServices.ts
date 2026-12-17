import type { ComponentType } from "react";
import { BusIcon, SubwayIcon, TrainIcon, type Icon } from "@/components/icons";
import { BusScene } from "@/components/transit/BusScene";
import { IntercityScene } from "@/components/transit/IntercityScene";
import { SubwayScene } from "@/components/transit/SubwayScene";
import { TrainsScene } from "@/components/transit/TrainsScene";
import type { Region } from "./transitTabs";

/*
 * Transit services: each can be one tab of the Transit card, once the user adds it ("Add transit"
 * lists them all, grouped by region). Each is named after its operator, in plain text (never a generic
 * word like "Trains": more regions and countries are coming; no logos or wordmarks). Adding a service
 * (MiWay, VIA Rail…) = one entry here, plus its agencies' providers on the server and in the data
 * build. Only services that work belong here.
 */
export interface TransitService {
  /** Also the tab's ID in the synced settings: never change it (GO Transit's is "trains", from before names). */
  id: string;
  /** The operator's name, in settings and the Add transit list ("GO Transit"). */
  name: string;
  /** Short default tab label ("GO"); the user can rename their tab. */
  label: string;
  /** One line for the Add transit list. */
  description: string;
  /** Where it runs: the Add transit list groups services under "Ontario, Canada". */
  region: Region;
  Icon: Icon;
  /** The agencies behind it (server provider IDs). */
  agencies: readonly string[];
  /** Its card background: an original illustration, static, with light and dark versions. */
  Scene: ComponentType;
  /**
   * "trips": scheduled departures, timetables and a trip planner (regional rail). "frequency": how often
   * trains run, live arrivals where trustworthy, line alerts and a map (subway and LRT). "intercity":
   * trains days apart across time zones (favourite trips first, the next trains over 14 days, each
   * time in its station's own zone). "stops": buses (saved stops, each route and direction's next buses
   * in minutes, live where a bus is on its way; route maps).
   */
  kind: "trips" | "frequency" | "intercity" | "stops";
  /** What its data is and the attribution its licence requires, shown with this service only. */
  notice: readonly string[];
  /** Links under the notice (terms its licence asks to pass on). */
  noticeLinks?: readonly { label: string; href: string }[];
  /** The operator's own website: the card links to it, and Book falls back to it when the feed lacks an ID. */
  site?: string;
}

/** The Access and Use Agreement's required legend (Section 3) and disclaimer (Section 5), verbatim. */
export const TRANSIT_LEGEND =
  "Data used in this product or service is provided with the permission of Metrolinx. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and assumes no responsibility for the accuracy or currency of the data used in this product or service.";
export const TRANSIT_DISCLAIMER =
  "The Data is provided on an “as is” and “as available” basis. You acknowledge that the Data provided may not be cleansed, completed or reconciled to ensure its accuracy and that any use, reproduction or redistribution of the Data shall be at your own risk. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and hereby disclaims all warranties, express or implied, including but not limited to implied warranties of merchantability, fitness for a particular purpose, accuracy and non-infringement.";


/** The City of Mississauga's Terms of Use: anyone passing on its data must include them, or this URL. */
export const MISSISSAUGA_TERMS = "http://www5.mississauga.ca/research_catalogue/CityofMississauga_TermsofUse.pdf";
/** The City's link has gone dead (Dec 2026): an archived copy of the same document. */
export const MISSISSAUGA_TERMS_ARCHIVED = "https://web.archive.org/web/20261209232032/http://www5.mississauga.ca/research_catalogue/CityofMississauga_TermsofUse.pdf";

const ONTARIO: Region = { country: "Canada", area: "Ontario" };
const CANADA: Region = { country: "Canada" };

export const TRANSIT_SERVICES: readonly TransitService[] = [
  {
    id: "via",
    name: "VIA Rail",
    label: "VIA",
    description: "Intercity trains across Canada: the next trains and their stops, in local time.",
    region: CANADA,
    Icon: TrainIcon,
    agencies: ["via"],
    Scene: IntercityScene,
    kind: "intercity",
    notice: [
      "Times are scheduled, from the published timetable, in each station’s local time. They don’t show delays or cancellations.",
      "Contains information licensed under the Open Government Licence – Canada.",
    ],
    site: "https://www.viarail.ca/en",
  },
  {
    id: "trains",
    name: "GO Transit",
    label: "GO",
    description: "GO trains and UP Express",
    region: ONTARIO,
    Icon: TrainIcon,
    agencies: ["go", "up"],
    Scene: TrainsScene,
    kind: "trips",
    notice: ["Times are scheduled, from the published timetable. They don’t show delays or cancellations.", TRANSIT_LEGEND, TRANSIT_DISCLAIMER],
  },
  {
    id: "ttc",
    name: "TTC",
    label: "TTC",
    description: "Subway and LRT lines: how often trains run, live arrivals and service alerts.",
    region: ONTARIO,
    Icon: SubwayIcon,
    agencies: ["ttc"],
    Scene: SubwayScene,
    kind: "frequency",
    notice: [
      "How often trains run is from the published schedule. Live times and alerts come from the TTC’s real-time feeds and can change.",
      "Contains information licensed under the Open Government Licence – Toronto.",
    ],
  },
  {
    id: "miway",
    name: "MiWay",
    label: "MiWay",
    description: "Mississauga buses: the next buses at your stops, live where a bus is on its way.",
    region: ONTARIO,
    Icon: BusIcon,
    agencies: ["miway"],
    Scene: BusScene,
    kind: "stops",
    notice: [
      "“Live” times are predictions for buses already on the road; other times are scheduled. Both can change.",
      "Contains data from the City of Mississauga, used under its Terms of Use. The City hasn’t endorsed this app.",
    ],
    noticeLinks: [
      { label: "City of Mississauga Terms of Use", href: MISSISSAUGA_TERMS },
      { label: "Terms of Use (archived copy)", href: MISSISSAUGA_TERMS_ARCHIVED },
    ],
    site: "https://www.mississauga.ca/miway-transit/",
  },
];

export const TRANSIT_SERVICE_IDS = TRANSIT_SERVICES.map((s) => s.id);
export const serviceById = (id: string | null) => TRANSIT_SERVICES.find((s) => s.id === id) ?? null;

