import type { ComponentType } from "react";
import { TrainIcon, type Icon } from "@/components/icons";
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
}

export const TRANSIT_SERVICES: readonly TransitService[] = [
  {
    id: "trains",
    label: "Trains",
    description: "Regional rail and the airport train: scheduled departures and trip planning.",
    Icon: TrainIcon,
    agencies: ["go", "up"],
    Scene: TrainsScene,
  },
];

export const TRANSIT_SERVICE_IDS = TRANSIT_SERVICES.map((s) => s.id);
export const serviceById = (id: string | null) => TRANSIT_SERVICES.find((s) => s.id === id) ?? null;
