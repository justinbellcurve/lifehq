"use client";

import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { CALLING_CODES } from "@/data/callingCodes";
import { useProfile, useTimeZone } from "@/lib/profile";
import { toDraft, validateProfile, type ProfileDraft, type ProfileErrors } from "@/lib/profileModel";
import { useSyncState } from "@/lib/store";
import { promptText } from "@/lib/timezoneModel";
import { zoneCity } from "@/lib/zoneTime";
import { TimeZoneField } from "./TimeZoneField";

/** Shown beside "Profile" in the menu. */
export function ProfileValue() {
  const { profile } = useProfile();
  return <>{profile?.preferredName ?? profile?.fullName?.split(" ")[0] ?? ""}</>;
}

function useCountries() {
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(["en-CA"], { type: "region" });
    } catch {
      /* old browser: codes only */
    }
    return Object.entries(CALLING_CODES)
      .map(([code, dial]) => ({ code, dial, name: names?.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name, "en-CA"));
  }, []);
}

function NotVerified() {
  return <span className="rounded-full bg-sunk px-2 py-0.5 text-xs font-medium text-muted">Not verified yet</span>;
}

function Field({ id, label, hint, error, extra, children }: { id: string; label: string; hint?: string; error?: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="label">
          {label}
        </label>
        {extra}
      </div>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, error?: string, hint?: boolean) => [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;

/**
 * Menu > Profile: names (the greeting), where reminders would go (email, mobile), and the time zone
 * reminders use. Saved with Save; nothing is sent yet, and contact details are never shown as verified
 * (only the server will be able to record that).
 */
export function ProfilePanel() {
  const { profile, save } = useProfile();
  const tz = useTimeZone();
  const { email: accountEmail } = useSyncState();
  const countries = useCountries();
  const id = useId();
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [zones, setZones] = useState<{ zone: string; home: string } | null>(null);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [status, setStatus] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const d = draft ?? toDraft(profile, CALLING_CODES);
  const z = zones ?? { zone: tz.settings?.zone ?? tz.device ?? "", home: tz.settings?.home ?? tz.device ?? "" };
  const edit = (patch: Partial<ProfileDraft>) => {
    setDraft({ ...d, ...patch });
    setStatus("");
  };
  const editZones = (patch: Partial<typeof z>) => {
    setZones({ ...z, ...patch });
    setStatus("");
  };
  const dial = CALLING_CODES[d.country] ?? "";
  const dirty = draft !== null || zones !== null;

  function submit() {
    const r = validateProfile(d, accountEmail, CALLING_CODES);
    if (r.errors) {
      setErrors(r.errors);
      setStatus("Check the highlighted fields.");
      const first = (["fullName", "preferredName", "otherEmail", "phone"] as const).find((k) => r.errors[k]);
      formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      return;
    }
    setErrors({});
    save(r.profile);
    if (zones && z.zone && z.home && (z.zone !== tz.settings?.zone || z.home !== tz.settings?.home)) {
      tz.save({ v: 1, zone: z.zone, home: z.home, ...(z.zone === tz.settings?.zone && tz.settings?.keptFor ? { keptFor: tz.settings.keptFor } : {}) });
    }
    setDraft(null);
    setZones(null);
    setStatus("Saved.");
  }

  const bubble = tz.prompt && promptText(tz.prompt);

  return (
    <form
      ref={formRef}
      className="grid gap-6 px-2 pt-1"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <section className="grid gap-4" aria-labelledby={`${id}-names`}>
        <h4 id={`${id}-names`} className="font-display text-lg font-bold">
          Name
        </h4>
        <Field id={`${id}-full`} label="Full name" error={errors.fullName}>
          <input
            id={`${id}-full`}
            data-field="fullName"
            className="field"
            autoComplete="name"
            value={d.fullName}
            aria-invalid={!!errors.fullName}
            aria-describedby={describedBy(`${id}-full`, errors.fullName)}
            onChange={(e) => edit({ fullName: e.target.value })}
          />
        </Field>
        <Field id={`${id}-pref`} label="Preferred name" hint="The greeting uses this, or your first name." error={errors.preferredName}>
          <input
            id={`${id}-pref`}
            data-field="preferredName"
            className="field"
            autoComplete="nickname"
            value={d.preferredName}
            aria-invalid={!!errors.preferredName}
            aria-describedby={describedBy(`${id}-pref`, errors.preferredName, true)}
            onChange={(e) => edit({ preferredName: e.target.value })}
          />
        </Field>
      </section>

      <section className="grid gap-4" aria-labelledby={`${id}-contact`}>
        <h4 id={`${id}-contact`} className="font-display text-lg font-bold">
          Where reminders go
        </h4>
        <fieldset className="grid gap-2">
          <legend className="label mb-1">Notification email</legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-1">
            <input type="radio" name={`${id}-email`} className="size-5 accent-accent" checked={d.emailMode === "account"} onChange={() => edit({ emailMode: "account" })} />
            <span className="grid min-w-0">
              <span className="font-medium">My sign-in email</span>
              <span className="truncate text-sm text-muted">{accountEmail ?? "Not signed in"}</span>
            </span>
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-1">
            <input type="radio" name={`${id}-email`} className="size-5 accent-accent" checked={d.emailMode === "other"} onChange={() => edit({ emailMode: "other" })} />
            <span className="font-medium">A different email</span>
          </label>
          {d.emailMode === "other" && (
            <Field id={`${id}-other`} label="Email for notifications" error={errors.otherEmail} extra={d.otherEmail.trim() && <NotVerified />}>
              <input
                id={`${id}-other`}
                data-field="otherEmail"
                type="email"
                inputMode="email"
                autoComplete="email"
                className="field"
                value={d.otherEmail}
                aria-invalid={!!errors.otherEmail}
                aria-describedby={describedBy(`${id}-other`, errors.otherEmail)}
                onChange={(e) => edit({ otherEmail: e.target.value })}
              />
            </Field>
          )}
          <p className="text-sm text-muted">This never changes the email you sign in with.</p>
        </fieldset>

        <div className="grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="label" id={`${id}-phone-label`}>
              Mobile number for texts
            </span>
            {d.phone.trim() && <NotVerified />}
          </div>
          <div className="grid gap-2">
            <select
              aria-label="Country"
              className="field min-w-0"
              value={d.country}
              onChange={(e) => edit({ country: e.target.value })}
            >
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} (+{c.dial})
                </option>
              ))}
            </select>
          <input
              id={`${id}-phone`}
              data-field="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              className="field w-full min-w-0"
              placeholder={dial === "1" ? "555 555 0123" : "Number"}
              aria-labelledby={`${id}-phone-label`}
              value={d.phone}
              aria-invalid={!!errors.phone}
              aria-describedby={describedBy(`${id}-phone`, errors.phone, true)}
              onChange={(e) => edit({ phone: e.target.value })}
            />
          </div>
          {errors.phone && (
            <p id={`${id}-phone-error`} className="text-sm font-medium text-danger">
              {errors.phone}
            </p>
          )}
          <p id={`${id}-phone-hint`} className="text-sm text-muted">
            Saved with its country code (+{dial}). Optional; needed only for text reminders.
          </p>
        </div>
      </section>

      <section className="grid gap-4" aria-labelledby={`${id}-tz`}>
        <h4 id={`${id}-tz`} className="font-display text-lg font-bold">
          Time zone
        </h4>
        {bubble && tz.prompt && (
          <div role="status" className="grid gap-3 rounded-xl border border-accent/40 bg-accent/10 p-3">
            <p className="text-sm">
              {bubble.text} This device is on {zoneCity(tz.prompt.to)} time.
            </p>
            <button
              type="button"
              className="btn btn-primary justify-self-start"
              onClick={() => {
                tz.update();
                setZones(null);
                setStatus(`Reminders now use ${zoneCity(tz.prompt!.to)} time.`);
              }}
            >
              Update
            </button>
          </div>
        )}
        <TimeZoneField
          label="Time zone for reminders"
          hint="Only reminders use it. Clocks on the dashboard follow this device."
          value={z.zone}
          onChange={(zone) => editZones({ zone })}
          device={tz.device}
        />
        <TimeZoneField
          label="Home time zone"
          hint="Coming back to it asks “Welcome back” instead of “travelling”."
          value={z.home}
          onChange={(home) => editZones({ home })}
          device={tz.device}
        />
      </section>

      <div className="sticky bottom-0 -mx-2 flex flex-wrap items-center gap-3 border-t border-line bg-bg px-2 py-3">
        <button type="submit" className="btn btn-primary">
          Save
        </button>
        {dirty && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setDraft(null);
              setZones(null);
              setErrors({});
              setStatus("");
            }}
          >
            Discard changes
          </button>
        )}
        <p className="text-sm text-muted" role="status" aria-live="polite">
          {status}
        </p>
      </div>
    </form>
  );
}
