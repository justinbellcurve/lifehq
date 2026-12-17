"use client";

import { CloseIcon, GlobeIcon } from "@/components/icons";
import { useZoneBanner } from "@/lib/profile";
import { promptText } from "@/lib/timezoneModel";

/**
 * "Looks like you're travelling. Update your time zone to Madrid?" on the dashboard, when this
 * device's zone differs from the profile's (reminders only) and someone has used this device since.
 * Never switches by itself. Keep: no device asks about that zone again until one leaves it. X: this
 * device only.
 */
export function ZoneBanner() {
  const { banner, update, keep, dismiss } = useZoneBanner();
  return (
    // Always rendered (absolutely placed while empty, so it takes no room), so the live region announces it.
    <div aria-live="polite" className={banner ? "lg:col-span-12" : "sr-only"}>
      {banner && (
        <section aria-label="Time zone" className="card flex flex-wrap items-center gap-x-4 gap-y-3 py-3 pr-2 pl-4">
          <GlobeIcon className="shrink-0 text-accent" />
          <p className="min-w-0 flex-1 basis-56">{promptText(banner).text}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={update}>
              {promptText(banner).update}
            </button>
            <button type="button" className="btn" onClick={keep}>
              {promptText(banner).keep}
            </button>
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={dismiss}>
              <CloseIcon width={18} height={18} />
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
