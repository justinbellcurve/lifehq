import type { ComponentType } from "react";
import { TrainsScene } from "@/components/transit/TrainsScene";

/*
 * Transit services: each is one tab of the Transit card. Adding a service = one entry here (plus its
 * agencies' providers on the server and in the data build). Only services with data belong here:
 * no placeholder tabs.
 */
export interface TransitService {
  /** Also the tab's ID in the synced settings: never change it. */
  id: string;
  /** Default tab label (the user can rename their tab). */
  label: string;
  /** The agencies behind it (server provider IDs). */
  agencies: readonly string[];
  /** Its card background: an original illustration, static, with light and dark versions. */
  Scene: ComponentType;
}

export const TRANSIT_SERVICES: readonly TransitService[] = [{ id: "trains", label: "Trains", agencies: ["go", "up"], Scene: TrainsScene }];

export const TRANSIT_SERVICE_IDS = TRANSIT_SERVICES.map((s) => s.id);
export const serviceById = (id: string | null) => TRANSIT_SERVICES.find((s) => s.id === id) ?? null;
