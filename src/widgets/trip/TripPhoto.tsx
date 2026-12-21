"use client";

import { useState } from "react";
import { CityPhotoImage } from "@/components/CityPhotoImage";
import { PhotoCredit } from "@/components/PhotoCredit";
import { SlideDots } from "@/components/SlideDots";
import { cityKey, useCityPhotos, type CityPhoto } from "@/lib/cityPhoto";
import { wrapIndex } from "@/lib/swipe";
import { useSlideshow, useSlideshowPause } from "@/lib/useSlideshow";
import { useSwipe } from "@/lib/useSwipe";
import { HOME, citySegments, currentSegment, destinationPlace, shortRange, type CitySegment, type Trip } from "@/lib/trips";

/**
 * Header image for a trip's itinerary: each city's photo (as on the card) with its name, dates and
 * credit. A trip through several cities cycles through them every 5 s, with dots to jump. Connections
 * aren't cities: YYZ → YUL → MAD shows Madrid only.
 */
export function TripPhoto({ trip, today }: { trip: Trip; today: string }) {
  const segments = citySegments(trip, HOME);
  const multi = segments.length > 1;
  const places = segments.length ? segments.map((g) => g.place) : [destinationPlace(trip, today)];
  const photos = useCityPhotos(places);
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});

  const pause = useSlideshowPause();
  const key = `${trip.id}:${places.map((p) => (p ? cityKey(p) : "")).join("|")}`;
  const [index, go] = useSlideshow(key, places.length, multi ? currentSegment(segments, today) : 0, pause.paused);

  const swipe = useSwipe(places.length, (d) => go(wrapIndex(index, d, places.length)));
  const place = places[index];
  const photo = photos[index];
  const layers = [...new Map(photos.filter((p): p is CityPhoto => !!p).map((p) => [p.id, p])).values()];
  // Nothing to show until a photo has loaded (a city-less or photo-less trip has no header).
  if (!layers.some((p) => loaded[p.id] !== false) || !place) return null;
  const segment: CitySegment | undefined = segments[index];

  return (
    <figure
      className="theme-dark relative aspect-[16/9] overflow-hidden rounded-xl bg-sunk text-ink"
      data-theme="dark"
      {...pause.handlers}
      {...swipe}
      // Both listen to moves: the pause to a mouse, the swipe to a finger.
      onPointerMove={(e) => (pause.handlers.onPointerMove(e), swipe.onPointerMove(e))}
    >
      {layers.map((p) => (
        <CityPhotoImage
          key={p.id}
          photo={p}
          widths={[640, 960]}
          sizes="(min-width: 40rem) 420px, 100vw"
          visible={p.id === photo?.id}
          onReady={(ok) => setLoaded((m) => ({ ...m, [p.id]: ok }))}
          className="absolute inset-0 size-full"
        />
      ))}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(6_17_16/0.35),transparent_35%,transparent_45%,rgb(6_17_16/0.88))]" aria-hidden="true" />
      <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3">
        <span key={index} data-swipe-follow className="grid min-w-0 gap-0.5 motion-safe:animate-[slide-in_400ms_ease-out]">
          <span className="font-display text-lg font-bold text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">
            {place.name}
            {segment && <span className="text-sm font-medium text-white/85"> · {shortRange(segment.start, segment.end)}</span>}
          </span>
          {photo && loaded[photo.id] && <PhotoCredit photo={photo} />}
        </span>
        {multi && <SlideDots label="Cities on this trip" items={places.map((p) => p?.name ?? "")} index={index} onPick={go} />}
      </figcaption>
    </figure>
  );
}
