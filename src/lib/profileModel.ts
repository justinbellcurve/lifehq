/*
 * The profile (synced key `profile`): names, where reminders would be sent, and validation. Pure,
 * tested in profile.test.ts. The time zone lives in its own key (timezoneModel.ts).
 *
 * Contact details are never marked verified here: verification will be recorded by the server only
 * (a table users can read but not write) once sending is built. Until then the UI always says
 * "Not verified yet" for a different email and the phone.
 */

export interface Profile {
  v: 1;
  fullName?: string;
  preferredName?: string;
  /** Absent: notifications go to the sign-in email. Never changes the sign-in email. */
  notifyEmail?: string;
  /** International format (+15555550123) and the country picked, since +1 is shared by many. */
  phone?: { country: string; e164: string };
}

export const PROFILE_KEY = "profile";

/** The greeting's name: the preferred name, else the first name, else none. */
export function greetingName(p: Profile | null | undefined): string | null {
  const preferred = p?.preferredName?.trim();
  if (preferred) return preferred;
  const first = p?.fullName?.trim().split(/\s+/)[0];
  return first || null;
}

/** What the form edits (strings, as typed). */
export interface ProfileDraft {
  fullName: string;
  preferredName: string;
  emailMode: "account" | "other";
  otherEmail: string;
  country: string;
  phone: string;
}

export type ProfileErrors = Partial<Record<"fullName" | "preferredName" | "otherEmail" | "phone", string>>;

export function toDraft(p: Profile | null, codes: Record<string, string>, defaultCountry = "CA"): ProfileDraft {
  const country = p?.phone?.country ?? defaultCountry;
  return {
    fullName: p?.fullName ?? "",
    preferredName: p?.preferredName ?? "",
    emailMode: p?.notifyEmail ? "other" : "account",
    otherEmail: p?.notifyEmail ?? "",
    country,
    phone: p?.phone ? nationalNumber(p.phone.e164, codes[country] ?? "") : "",
  };
}

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
export const isEmail = (s: string) => EMAIL.test(s.trim());

/**
 * A phone number as typed → international format, or an error to show. `code` is the country's
 * calling code ("1", "44"). Spaces, dashes, dots and brackets are ignored; a leading + means the
 * number already has its country code.
 */
export function toE164(input: string, code: string): { e164: string } | { error: string } {
  const raw = input.trim();
  if (/[^\d\s().+-]/.test(raw)) return { error: "Use digits only (spaces and dashes are fine)." };
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    if (!digits.startsWith(code)) return { error: `That number doesn't start with +${code}, this country's code. Pick its country first.` };
    digits = digits.slice(code.length);
  } else if (code === "1" && digits.length === 11 && digits.startsWith("1")) {
    digits = digits.slice(1);
  } else if (code !== "1" && digits.startsWith("0")) {
    digits = digits.slice(1); // the trunk 0 isn't dialled from abroad (07700… → +44 7700…)
  }
  if (code === "1") {
    if (digits.length !== 10 || !/^[2-9]/.test(digits)) return { error: "Enter the 10-digit number, area code first." };
  } else if (digits.length < 4 || code.length + digits.length > 15) {
    return { error: digits.length < 4 ? "That number looks too short." : "That number looks too long." };
  }
  return { e164: `+${code}${digits}` };
}

/** The number without its country code, for editing ("+15555550123" → "555 555 0123"). */
export function nationalNumber(e164: string, code: string): string {
  const rest = e164.startsWith(`+${code}`) ? e164.slice(code.length + 1) : e164.replace(/^\+/, "");
  return code === "1" && rest.length === 10 ? `${rest.slice(0, 3)} ${rest.slice(3, 6)} ${rest.slice(6)}` : rest;
}

/** "+1 555 555 0123". */
export function formatPhone(p: { country: string; e164: string }, codes: Record<string, string>): string {
  const code = codes[p.country] ?? "";
  return `+${code} ${nationalNumber(p.e164, code)}`;
}

/** Check the form; returns the profile to save, or the errors to show (keyed by field). */
export function validateProfile(
  d: ProfileDraft,
  accountEmail: string | null,
  codes: Record<string, string>,
): { profile: Profile; errors?: undefined } | { errors: ProfileErrors; profile?: undefined } {
  const errors: ProfileErrors = {};
  const fullName = d.fullName.trim().replace(/\s+/g, " ");
  const preferredName = d.preferredName.trim().replace(/\s+/g, " ");
  if (fullName.length > 100) errors.fullName = "Keep it under 100 characters.";
  if (preferredName.length > 50) errors.preferredName = "Keep it under 50 characters.";

  let notifyEmail: string | undefined;
  if (d.emailMode === "other") {
    const e = d.otherEmail.trim();
    if (!e) errors.otherEmail = "Enter the email to use, or choose your sign-in email.";
    else if (!isEmail(e)) errors.otherEmail = "That doesn't look like an email. It should look like name@example.com.";
    else if (!accountEmail || e.toLowerCase() !== accountEmail.toLowerCase()) notifyEmail = e;
  }

  let phone: Profile["phone"];
  if (d.phone.trim()) {
    const code = codes[d.country];
    if (!code) errors.phone = "Pick the number's country.";
    else {
      const r = toE164(d.phone, code);
      if ("error" in r) errors.phone = r.error;
      else phone = { country: d.country, e164: r.e164 };
    }
  }

  if (Object.keys(errors).length) return { errors };
  return {
    profile: {
      v: 1,
      ...(fullName ? { fullName } : {}),
      ...(preferredName ? { preferredName } : {}),
      ...(notifyEmail ? { notifyEmail } : {}),
      ...(phone ? { phone } : {}),
    },
  };
}

/** A saved value, checked. */
export function readProfile(raw: unknown): Profile | null {
  const o = raw as Partial<Profile> | null;
  if (!o || typeof o !== "object") return null;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
  const phone = o.phone && typeof o.phone.e164 === "string" && typeof o.phone.country === "string" ? { country: o.phone.country, e164: o.phone.e164 } : undefined;
  return {
    v: 1,
    ...(str(o.fullName) ? { fullName: str(o.fullName) } : {}),
    ...(str(o.preferredName) ? { preferredName: str(o.preferredName) } : {}),
    ...(str(o.notifyEmail) ? { notifyEmail: str(o.notifyEmail) } : {}),
    ...(phone ? { phone } : {}),
  };
}
