"use client";

import { useState } from "react";
import { CityPhotoImage } from "@/components/CityPhotoImage";
import { ShuffleIcon } from "@/components/icons";
import { PhotoCredit } from "@/components/PhotoCredit";
import { useCityPhoto } from "@/lib/cityPhoto";
import { destinationPlace, type Trip } from "@/lib/trips";

/** Header image for a trip's itinerary: the same city photo as the card, with credit and Shuffle. */
export function TripPhoto({ trip, today }: { trip: Trip; today: string }) {
  const place = destinationPlace(trip, today);
  const { photo, shuffle } = useCityPhoto(place);
  const [failed, setFailed] = useState<string | null>(null);
  if (!photo || failed === photo.id) return null;

  return (
    <figure className="theme-dark relative aspect-[16/9] overflow-hidden rounded-xl bg-sunk text-ink" data-theme="dark">
      <CityPhotoImage
        key={photo.id}
        photo={photo}
        widths={[640, 960]}
        sizes="(min-width: 40rem) 420px, 100vw"
        onReady={(ok) => setFailed(ok ? null : photo.id)}
        className="absolute inset-0 size-full"
      />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(6_17_16/0.35),transparent_35%,transparent_45%,rgb(6_17_16/0.88))]" aria-hidden="true" />
      {shuffle && (
        <button
          type="button"
          className="absolute top-2 right-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-black/45 px-3 text-sm font-medium text-white backdrop-blur-sm hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          onClick={shuffle}
        >
          <ShuffleIcon width={16} height={16} /> Shuffle photo
        </button>
      )}
      <figcaption className="absolute inset-x-0 bottom-0 grid gap-0.5 p-3">
        {place && <span className="font-display text-lg font-bold text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">{place.name}</span>}
        <PhotoCredit photo={photo} />
      </figcaption>
    </figure>
  );
}
