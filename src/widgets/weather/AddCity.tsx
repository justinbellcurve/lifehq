"use client";

import { CityField } from "@/components/CityField";
import type { Place } from "@/lib/trips";

/** Search for a city (Open-Meteo geocoding) and add it; choosing one saves it right away. */
export function AddCity({ onAdd }: { onAdd: (place: Place) => void }) {
  return (
    <div className="grid gap-3 px-2">
      <CityField label="City" value={null} onChange={(p) => p && onAdd(p)} hint="Type a city, then choose it from the list." />
    </div>
  );
}
