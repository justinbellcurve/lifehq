import type { ComponentType } from "react";
import { SubwayIcon, TrainIcon, type Icon } from "@/components/icons";
import { SubwayScene } from "@/components/transit/SubwayScene";
import { TrainsScene } from "@/components/transit/TrainsScene";

/*
 * Transit services: each can be one tab of the Transit card, once the user adds it ("Add transit"
 * lists them all). Adding a service (MiWay, VIA Rail…) = one entry here, plus its agencies'
 * providers on the server and in the data build. Only services that work belong here.
 */
export interface TransitService {
  /** Also the tab's ID in the synced settings: never change it. */
  id: string;
  /** Default tab label (the user can rename their tab). */
  label: string;
  /** One line for the Add transit list. */
  description: string;
  Icon: Icon;
  /** The agencies behind it (server provider IDs). */
  agencies: readonly string[];
  /** Its card background: an original illustration, static, with light and dark versions. */
  Scene: ComponentType;
  /**
   * "trips": scheduled departures, timetables and a trip planner (regional rail). "frequency": how often
   * trains run, live arrivals where trustworthy, line alerts and a map (subway and LRT).
   */
  kind: "trips" | "frequency";
  /** What its data is and the attribution its licence requires, shown with this service only. */
  notice: readonly string[];
}

/** The Access and Use Agreement's required legend (Section 3) and disclaimer (Section 5), verbatim. */
export const TRANSIT_LEGEND =
  "Data used in this product or service is provided with the permission of Metrolinx. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and assumes no responsibility for the accuracy or currency of the data used in this product or service.";
export const TRANSIT_DISCLAIMER =
  "The Data is provided on an “as is” and “as available” basis. You acknowledge that the Data provided may not be cleansed, completed or reconciled to ensure its accuracy and that any use, reproduction or redistribution of the Data shall be at your own risk. Metrolinx makes no representations or warranties of any kind, express or implied, with respect to the Data and hereby disclaims all warranties, express or implied, including but not limited to implied warranties of merchantability, fitness for a particular purpose, accuracy and non-infringement.";


export const TRANSIT_SERVICES: readonly TransitService[] = [
  {
    id: "trains",
    label: "Trains",
    description: "Regional rail and the airport train: scheduled departures and trip planning.",
    Icon: TrainIcon,
    agencies: ["go", "up"],
    Scene: TrainsScene,
    kind: "trips",
    notice: ["Times are scheduled, from the published timetable. They don’t show delays or cancellations.", TRANSIT_LEGEND, TRANSIT_DISCLAIMER],
  },
  {
    id: "ttc",
    label: "TTC",
    description: "Subway and LRT lines: how often trains run, live arrivals and service alerts.",
    Icon: SubwayIcon,
    agencies: ["ttc"],
    Scene: SubwayScene,
    kind: "frequency",
    notice: [
      "How often trains run is from the published schedule. Live times and alerts come from the TTC’s real-time feeds and can change.",
      "Contains information licensed under the Open Government Licence – Toronto.",
    ],
  },
];

export const TRANSIT_SERVICE_IDS = TRANSIT_SERVICES.map((s) => s.id);
export const serviceById = (id: string | null) => TRANSIT_SERVICES.find((s) => s.id === id) ?? null;
