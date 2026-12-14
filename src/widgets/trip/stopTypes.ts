import { BedIcon, PlaneIcon, TicketIcon, type Icon } from "@/components/icons";
import type { StopType } from "@/lib/trips";

export const STOP_TYPES: { type: StopType; label: string; Icon: Icon }[] = [
  { type: "flight", label: "Flight", Icon: PlaneIcon },
  { type: "stay", label: "Stay", Icon: BedIcon },
  { type: "activity", label: "Activity", Icon: TicketIcon },
];

