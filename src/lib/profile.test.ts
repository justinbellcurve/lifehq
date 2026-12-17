// Profile and time zone rules, with made-up names, emails and numbers. Run: npm test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CALLING_CODES } from "../data/callingCodes.ts";
import { greetingName, readProfile, toDraft, toE164, validateProfile, type ProfileDraft } from "./profileModel.ts";
import { deviceMoved, firstFill, keepFor, promptText, switchTo, zonePrompt } from "./timezoneModel.ts";

const ACCOUNT = "signin@example.com";
const draft = (d: Partial<ProfileDraft> = {}): ProfileDraft => ({ fullName: "", preferredName: "", emailMode: "account", otherEmail: "", country: "CA", phone: "", ...d });

describe("greeting name", () => {
  it("preferred name, then first name, then none", () => {
    assert.equal(greetingName({ v: 1, fullName: "Alex Q. Example", preferredName: "Lex" }), "Lex");
    assert.equal(greetingName({ v: 1, fullName: "  Alex Q. Example " }), "Alex");
    assert.equal(greetingName({ v: 1, preferredName: "   " }), null);
    assert.equal(greetingName(null), null);
  });
});

describe("profile form", () => {
  it("saves names trimmed and leaves empty fields out", () => {
    const r = validateProfile(draft({ fullName: "  Alex   Example ", preferredName: "" }), ACCOUNT, CALLING_CODES);
    assert.deepEqual(r.profile, { v: 1, fullName: "Alex Example" });
  });

  it("the sign-in email by default; a different one must look like an email", () => {
    assert.equal(validateProfile(draft(), ACCOUNT, CALLING_CODES).profile?.notifyEmail, undefined);
    assert.match(validateProfile(draft({ emailMode: "other" }), ACCOUNT, CALLING_CODES).errors?.otherEmail ?? "", /Enter the email/);
    assert.match(validateProfile(draft({ emailMode: "other", otherEmail: "alex@example" }), ACCOUNT, CALLING_CODES).errors?.otherEmail ?? "", /name@example.com/);
    assert.equal(validateProfile(draft({ emailMode: "other", otherEmail: " alerts@example.org " }), ACCOUNT, CALLING_CODES).profile?.notifyEmail, "alerts@example.org");
    assert.equal(validateProfile(draft({ emailMode: "other", otherEmail: "SIGNIN@example.com" }), ACCOUNT, CALLING_CODES).profile?.notifyEmail, undefined, "the same as the sign-in email");
  });

  it("phone numbers are stored in international format", () => {
    assert.deepEqual(toE164("(555) 555-0123", "1"), { e164: "+15555550123" });
    assert.deepEqual(toE164("1 555 555 0123", "1"), { e164: "+15555550123" });
    assert.deepEqual(toE164("+1 555 555 0123", "1"), { e164: "+15555550123" });
    assert.deepEqual(toE164("07700 900123", "44"), { e164: "+447700900123" }, "the trunk 0 is dropped");
    assert.match((toE164("555 0123", "1") as { error: string }).error, /10-digit/);
    assert.match((toE164("+44 7700 900123", "1") as { error: string }).error, /\+1/);
    assert.match((toE164("555-CALL-NOW", "1") as { error: string }).error, /digits/);
    const r = validateProfile(draft({ country: "GB", phone: "07700 900123" }), ACCOUNT, CALLING_CODES);
    assert.deepEqual(r.profile?.phone, { country: "GB", e164: "+447700900123" });
  });

  it("round-trips through the form", () => {
    const p = { v: 1 as const, fullName: "Alex Example", notifyEmail: "alerts@example.org", phone: { country: "CA", e164: "+15555550123" } };
    const d = toDraft(p, CALLING_CODES);
    assert.equal(d.phone, "555 555 0123");
    assert.equal(d.emailMode, "other");
    assert.deepEqual(validateProfile(d, ACCOUNT, CALLING_CODES).profile, p);
  });

  it("a saved value never carries a verified flag the user could set", () => {
    const p = readProfile({ v: 1, fullName: "Alex Example", phone: { country: "CA", e164: "+15555550123", verified: true }, emailVerified: true });
    assert.deepEqual(p, { v: 1, fullName: "Alex Example", phone: { country: "CA", e164: "+15555550123" } });
  });
});

describe("time zone prompts", () => {
  const TO = "America/Toronto";
  const now = Date.parse("2026-12-17T12:00:00Z");

  it("fills in from the device, with that as home", () => {
    assert.deepEqual(firstFill(TO), { v: 1, zone: TO, home: TO });
  });

  it("doesn't ask when the zone matches, or shows the same clock for months", () => {
    assert.equal(zonePrompt(firstFill(TO), TO, now), null);
    assert.equal(zonePrompt(firstFill(TO), "America/New_York", now), null);
  });

  it("Toronto > Madrid > Lisbon > Toronto: travelling, travelling, then welcome back", () => {
    let s = firstFill(TO);
    let p = zonePrompt(s, "Europe/Madrid", now);
    assert.deepEqual(promptText(p!), { text: "Looks like you're travelling. Update your time zone to Madrid?", update: "Update", keep: "Keep Toronto" });
    s = switchTo(s, "Europe/Madrid");
    p = zonePrompt(s, "Europe/Lisbon", now);
    assert.equal(p?.kind, "travelling");
    s = switchTo(s, "Europe/Lisbon");
    p = zonePrompt(s, TO, now);
    assert.equal(p?.kind, "home");
    assert.equal(promptText(p!).text, "Welcome back. Switch to Toronto time?");
    assert.equal(promptText(p!).keep, "Keep Lisbon");
  });

  it("Keep stops the banner on every device for that zone; the Profile bubble stays", () => {
    const s = keepFor(firstFill(TO), "Europe/Madrid");
    assert.equal(zonePrompt(s, "Europe/Madrid", now, true), null, "banner");
    assert.equal(zonePrompt(s, "Europe/Madrid", now)?.kind, "travelling", "bubble");
  });

  it("a Mac that stays home never clears Keep; a device leaving the kept zone does", () => {
    const s = keepFor(firstFill(TO), "Europe/Madrid");
    assert.equal(deviceMoved(s, TO, TO), s, "Mac: still Toronto");
    assert.equal(deviceMoved(s, null, TO), s, "a new device");
    assert.equal(deviceMoved(s, "Europe/Paris", TO), s, "a device that wasn't in Madrid");
    const after = deviceMoved(s, "Europe/Madrid", "Europe/Lisbon");
    assert.equal(after.keptFor, undefined);
    assert.equal(zonePrompt(after, "Europe/Lisbon", now, true)?.kind, "travelling");
  });

  it("two devices: a phone in Madrid asks, a Mac in Toronto doesn't", () => {
    const s = firstFill(TO);
    assert.equal(zonePrompt(s, TO, now, true), null);
    assert.equal(zonePrompt(s, "Europe/Madrid", now, true)?.kind, "travelling");
  });
});
