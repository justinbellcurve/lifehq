import type { SVGProps } from "react";
import { BedIcon, PlaneIcon, TicketIcon } from "@/components/icons";
import type { StopType } from "@/lib/trips";

/** The icon for a stop type (flight, stay, activity). */
export function StopIcon({ type, ...props }: { type: StopType } & SVGProps<SVGSVGElement>) {
  if (type === "flight") return <PlaneIcon {...props} />;
  if (type === "stay") return <BedIcon {...props} />;
  return <TicketIcon {...props} />;
}
